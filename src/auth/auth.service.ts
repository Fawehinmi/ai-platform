import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { randomInt } from 'crypto';
import { MailService } from '../mailer/mail.service';
import { normalizeRoles, primaryRole } from '../users/roles';
import { UserDocument } from '../users/users.schema';
import { UsersService } from '../users/users.service';
import { ProviderAuthDto, SignInDto, SignUpDto, VerifyOtpDto } from './auth.dto';

const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;
/** Accounts made by the seed script sign in with this code. Never outside development. */
const TEST_CODE = process.env.TEST_SIGNIN_CODE || '123456';
const TEST_ACCOUNT = /@aibbi\.test$/;

interface OtpRecord {
  otpHash?: string;
  otpExpiresAt?: Date;
  otpAttempts?: number;
  save(): Promise<unknown>;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly mailService: MailService,
    private readonly jwtService: JwtService,
  ) {}

  async signUp(dto: SignUpDto): Promise<{ message: string }> {
    const { email, firstName, lastName, referralCode } = dto;
    const existingUser = await this.usersService.findOne(email);
    if (existingUser) {
      throw new ConflictException('An account already uses this email. Sign in instead.');
    }

    const otp = this.generateOtp(email);
    await this.usersService.createOrUpdateUnverified(
      email,
      firstName.trim(),
      lastName?.trim() ?? '',
      await bcrypt.hash(otp, 10),
      new Date(Date.now() + OTP_TTL_MS),
      referralCode?.trim().toUpperCase() || undefined,
    );

    await this.sendCode(email, otp);
    return { message: 'We sent a code to your email.' };
  }

  async signIn(dto: SignInDto): Promise<{ message: string }> {
    const user = await this.usersService.findOne(dto.email);
    if (!user) {
      throw new BadRequestException('No account uses this email. Create an account first.');
    }
    if (user.isActive === false) {
      throw new ForbiddenException('This account has been deactivated. Contact support for help.');
    }

    const otp = this.generateOtp(dto.email);
    user.otpHash = await bcrypt.hash(otp, 10);
    user.otpExpiresAt = new Date(Date.now() + OTP_TTL_MS);
    user.otpAttempts = 0;
    user.lastOtpSentAt = new Date();
    await user.save();

    await this.sendCode(dto.email, otp);
    return { message: 'We sent a sign-in code to your email.' };
  }

  async verifyOtp(dto: VerifyOtpDto): Promise<{ access_token: string; newUser: boolean }> {
    const { email, otp } = dto;

    const unverifiedUser = await this.usersService.findUnverified(email);
    if (unverifiedUser) {
      await this.checkOtp(unverifiedUser, otp);

      let referredById: string | undefined;
      if (unverifiedUser.referralCode) {
        const referrer = await this.usersService.findByReferralCode(unverifiedUser.referralCode);
        if (referrer) referredById = referrer._id.toString();
      }

      const user = await this.usersService.create(unverifiedUser.email, unverifiedUser.firstName, unverifiedUser.lastName, referredById);
      user.isVerified = true;
      await user.save();

      await this.usersService.deleteUnverified(email);
      await this.usersService.recordDailyStreak(user._id.toString());
      return this.issueToken(user, true);
    }

    const user = await this.usersService.findOne(email);
    if (user) {
      if (user.isActive === false) {
        throw new ForbiddenException('This account has been deactivated. Contact support for help.');
      }
      await this.checkOtp(user, otp);

      user.isVerified = true;
      user.otpHash = undefined;
      user.otpExpiresAt = undefined;
      user.otpAttempts = 0;
      await user.save();

      await this.usersService.recordDailyStreak(user._id.toString());
      return this.issueToken(user, false);
    }

    throw new UnauthorizedException('Request a new code to sign in.');
  }

  async providerAuth(dto: ProviderAuthDto): Promise<{ access_token: string; newUser: boolean }> {
    const { email, firstName, lastName } = dto;

    const user = await this.usersService.findOne(email);
    if (user) {
      if (user.isActive === false) {
        throw new ForbiddenException('This account has been deactivated. Contact support for help.');
      }
      if (!user.firstName && firstName) user.firstName = firstName;
      if (!user.lastName && lastName) user.lastName = lastName;
      user.isVerified = true;
      await user.save();

      await this.usersService.recordDailyStreak(user._id.toString());
      return this.issueToken(user, false);
    }

    const newUser = await this.usersService.create(email, firstName, lastName);
    newUser.isVerified = true;
    await newUser.save();

    await this.usersService.recordDailyStreak(newUser._id.toString());
    return this.issueToken(newUser, true);
  }

  private isDevelopment(): boolean {
    return process.env.NODE_ENV !== 'production';
  }

  /** Seed accounts on the reserved aibbi.test domain, outside production only */
  private isTestAccount(email: string): boolean {
    return this.isDevelopment() && TEST_ACCOUNT.test(email.trim().toLowerCase());
  }

  private generateOtp(email: string): string {
    if (this.isTestAccount(email)) return TEST_CODE;
    return randomInt(100000, 1000000).toString();
  }

  private async sendCode(email: string, otp: string): Promise<void> {
    if (this.isTestAccount(email)) {
      this.logger.log(`Test account ${email}: sign in with code ${TEST_CODE}`);
      return;
    }
    if (this.isDevelopment() && process.env.LOG_SIGNIN_CODES === 'true') {
      this.logger.warn(`Sign-in code for ${email}: ${otp} (shown because LOG_SIGNIN_CODES=true, never in production)`);
    }
    try {
      await this.mailService.sendOtp(email, otp);
    } catch (error) {
      if (this.isDevelopment()) {
        this.logger.warn(`Email isn't working, so here is the sign-in code for ${email}: ${otp} (shown only outside production)`);
        return;
      }
      this.logger.error(`Could not send a code to ${email}`, (error as Error)?.stack);
      throw new ServiceUnavailableException("We couldn't send the email. Try again in a minute.");
    }
  }

  private async checkOtp(record: OtpRecord, otp: string): Promise<void> {
    if (!record.otpHash || !record.otpExpiresAt) {
      throw new UnauthorizedException('Request a new code to sign in.');
    }
    if (record.otpExpiresAt < new Date()) {
      throw new UnauthorizedException('This code has expired. Request a new one.');
    }
    if ((record.otpAttempts ?? 0) >= MAX_OTP_ATTEMPTS) {
      throw new UnauthorizedException('Too many wrong attempts. Request a new code.');
    }

    const isMatch = await bcrypt.compare(otp, record.otpHash);
    if (!isMatch) {
      record.otpAttempts = (record.otpAttempts ?? 0) + 1;
      await record.save();
      const left = MAX_OTP_ATTEMPTS - record.otpAttempts;
      throw new UnauthorizedException(
        left > 0 ? `That code is wrong. ${left} attempt${left === 1 ? '' : 's'} left.` : 'Too many wrong attempts. Request a new code.',
      );
    }
  }

  private async issueToken(user: UserDocument, newUser: boolean): Promise<{ access_token: string; newUser: boolean }> {
    const roles = normalizeRoles(user.roles, user.role);
    const payload = {
      sub: user._id.toString(),
      email: user.email,
      role: primaryRole(roles),
      roles,
      onboardingCompleted: user.onboardingCompleted,
      firstName: user.firstName ?? '',
      lastName: user.lastName ?? '',
    };
    return {
      access_token: await this.jwtService.signAsync(payload),
      newUser,
    };
  }
}
