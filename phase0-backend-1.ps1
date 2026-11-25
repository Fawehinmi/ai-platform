# AI-BBI - Phase 0, backend script 1 of 3: sign-in security, error handling, onboarding
$ErrorActionPreference = "Stop"
$root = (Get-Location).Path
if (-not (Test-Path -LiteralPath (Join-Path $root "nest-cli.json"))) { throw "Run this from your BACKEND project root (the folder with nest-cli.json)." }
$utf8 = New-Object System.Text.UTF8Encoding $false
function Write-ProjectFile([string]$RelativePath, [string]$Content) {
  $full = [System.IO.Path]::Combine($root, $RelativePath)
  [System.IO.Directory]::CreateDirectory([System.IO.Path]::GetDirectoryName($full)) | Out-Null
  [System.IO.File]::WriteAllText($full, ($Content -replace "`r`n", "`n") + "`n", $utf8)
  Write-Host "  wrote $RelativePath"
}
function Remove-ProjectFile([string]$RelativePath) {
  $full = [System.IO.Path]::Combine($root, $RelativePath)
  if (Test-Path -LiteralPath $full) { Remove-Item -LiteralPath $full -Force; Write-Host "  removed $RelativePath" }
}
Write-Host "Phase 0 backend 1: sign-in security, error handling, onboarding"

# Debug scripts that contained database credentials
Remove-ProjectFile "check.ts"
Remove-ProjectFile "check2.js"

Write-ProjectFile "src/config/configuration.ts" @'
export default () => ({
  appName: process.env.APP_NAME ?? 'AI-BBI',
  frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:3000',
  /** Shared with the Next.js server. Required for Google and GitHub sign-in. */
  internalApiSecret: process.env.INTERNAL_API_SECRET,
  database: {
    uri: process.env.MONGODB_URI,
  },
  jwt: {
    secret: process.env.JWT_SECRET,
    expiresIn: process.env.JWT_EXPIRES_IN,
  },
  openai: {
    apiKey: process.env.OPENAI_API_KEY,
  },
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    apiSecret: process.env.CLOUDINARY_API_SECRET,
  },
  paystack: {
    secretKey: process.env.PAYSTACK_SECRET_KEY,
  },
});
'@

Write-ProjectFile "src/common/app-exception.filter.ts" @'
import { ArgumentsHost, BadRequestException, Catch, ConflictException } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';

/**
 * Turns common database errors into clear responses instead of 500s:
 * - a malformed id in a URL or body becomes 400
 * - a duplicate value on a unique field becomes 409
 * Everything else is handled by Nest as usual.
 */
@Catch()
export class AppExceptionFilter extends BaseExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    if (exception instanceof Error) {
      if (exception.name === 'BSONError' || exception.name === 'CastError') {
        return super.catch(new BadRequestException('That id is not valid.'), host);
      }
      if ((exception as { code?: number }).code === 11000) {
        return super.catch(new ConflictException('That name or value is already in use.'), host);
      }
    }
    return super.catch(exception, host);
  }
}
'@

Write-ProjectFile "src/main.ts" @'
import { ValidationPipe } from '@nestjs/common';
import { HttpAdapterHost, NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { AppExceptionFilter } from './common/app-exception.filter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { rawBody: true });

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  const { httpAdapter } = app.get(HttpAdapterHost);
  app.useGlobalFilters(new AppExceptionFilter(httpAdapter));
  app.enableShutdownHooks();

  await app.listen(process.env.PORT ?? 7000);
}
void bootstrap();
'@

Write-ProjectFile "src/app.module.ts" @'
import { Logger, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { ThrottlerModule } from '@nestjs/throttler';
import { Connection } from 'mongoose';

import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AssessmentsModule } from './assessments/assessments.module';
import { AuthModule } from './auth/auth.module';
import configuration from './config/configuration';
import { CoursesModule } from './courses/courses.module';
import { EligibilityModule } from './eligibility/eligibility.module';
import { EnrollmentsModule } from './enrollments/enrollments.module';
import { LearnerLevelsModule } from './learner-levels/learner-levels.module';
import { LessonsModule } from './lessons/lessons.module';
import { PaymentsModule } from './payments/payments.module';
import { PlacementQuestionsModule } from './placement-questions/placement-questions.module';
import { RecommendationsModule } from './recommendations/recommendations.module';
import { RewardsModule } from './rewards/rewards.module';
import { SectionsModule } from './sections/sections.module';
import { SkillMasteryModule } from './skill-mastery/skill-mastery.module';
import { SkillsModule } from './skills/skills.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
    }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        uri: config.get<string>('database.uri'),
        onConnectionCreate: (connection: Connection) => {
          const logger = new Logger('MongoDB');
          connection.on('connected', () => logger.log('Database connected'));
          connection.on('error', (err) => logger.error('Database connection error', err));
          connection.on('disconnected', () => logger.warn('Database disconnected'));
          return connection;
        },
      }),
    }),
    // Rate limits are applied per route (see the auth controller), not globally,
    // because every request arrives through the Next.js server.
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60_000, limit: 60 }],
      errorMessage: 'Too many attempts. Wait a minute and try again.',
    }),
    AuthModule,
    UsersModule,
    LearnerLevelsModule,
    PlacementQuestionsModule,
    CoursesModule,
    SectionsModule,
    LessonsModule,
    AssessmentsModule,
    EnrollmentsModule,
    PaymentsModule,
    RewardsModule,
    SkillsModule,
    SkillMasteryModule,
    EligibilityModule,
    RecommendationsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
'@

Write-ProjectFile "src/auth/auth.dto.ts" @'
import { IsEmail, IsIn, IsNotEmpty, IsOptional, IsString, Matches } from 'class-validator';

export class SignInDto {
  @IsEmail()
  @IsNotEmpty()
  email: string;
}

export class SignUpDto {
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @IsString()
  @IsNotEmpty()
  firstName: string;

  /** Optional so people with a single name can sign up */
  @IsString()
  @IsOptional()
  lastName?: string;

  @IsString()
  @IsOptional()
  referralCode?: string;
}

export class VerifyOtpDto {
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @Matches(/^\d{6}$/, { message: 'Enter the 6-digit code.' })
  otp: string;
}

export class ProviderAuthDto {
  @IsEmail()
  @IsNotEmpty()
  email: string;

  @IsString()
  @IsOptional()
  firstName?: string;

  @IsString()
  @IsOptional()
  lastName?: string;

  @IsIn(['google', 'github'])
  @IsOptional()
  provider?: string;
}
'@

Write-ProjectFile "src/auth/email-throttler.guard.ts" @'
import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

/**
 * Rate-limits by the email in the request body. Limiting by IP would not work
 * because every request reaches the backend from the Next.js server.
 */
@Injectable()
export class EmailThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    return email || req.ip;
  }
}
'@

Write-ProjectFile "src/auth/internal-secret.guard.ts" @'
import { CanActivate, ExecutionContext, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'crypto';
import { Request } from 'express';

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Only the Next.js server knows INTERNAL_API_SECRET, so routes behind this guard
 * can't be called directly from the internet.
 */
@Injectable()
export class InternalSecretGuard implements CanActivate {
  private readonly logger = new Logger(InternalSecretGuard.name);

  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const expected = this.config.get<string>('internalApiSecret');
    if (!expected) {
      this.logger.error('INTERNAL_API_SECRET is not set, so Google and GitHub sign-in are disabled.');
      throw new ForbiddenException('Social sign-in is not configured.');
    }

    const request = context.switchToHttp().getRequest<Request>();
    const provided = request.headers['x-internal-secret'];
    if (typeof provided !== 'string' || !safeEqual(provided, expected)) {
      throw new ForbiddenException();
    }
    return true;
  }
}
'@

Write-ProjectFile "src/auth/auth.guard.ts" @'
import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly jwtService: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request & { user?: unknown }>();
    const token = this.extractTokenFromHeader(request);
    if (!token) {
      throw new UnauthorizedException();
    }
    try {
      request.user = await this.jwtService.verifyAsync(token);
    } catch {
      throw new UnauthorizedException();
    }
    return true;
  }

  private extractTokenFromHeader(request: Request): string | undefined {
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    return type === 'Bearer' ? token : undefined;
  }
}
'@

Write-ProjectFile "src/auth/roles.guard.ts" @'
import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '../users/users.schema';
import { ROLES_KEY } from './roles.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const { user } = context.switchToHttp().getRequest<{ user?: { role?: UserRole } }>();
    if (!user?.role || !requiredRoles.includes(user.role)) {
      throw new ForbiddenException('You do not have permission for this resource.');
    }
    return true;
  }
}
'@

Write-ProjectFile "src/auth/auth.controller.ts" @'
import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ProviderAuthDto, SignInDto, SignUpDto, VerifyOtpDto } from './auth.dto';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { EmailThrottlerGuard } from './email-throttler.guard';
import { InternalSecretGuard } from './internal-secret.guard';

const ONE_MINUTE = 60_000;

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /** Emails a sign-in code. At most 3 requests a minute per email. */
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @UseGuards(EmailThrottlerGuard)
  @Throttle({ default: { limit: 3, ttl: ONE_MINUTE } })
  signIn(@Body() dto: SignInDto) {
    return this.authService.signIn(dto);
  }

  /** Starts sign-up and emails a code. At most 3 requests a minute per email. */
  @Post('signup')
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(EmailThrottlerGuard)
  @Throttle({ default: { limit: 3, ttl: ONE_MINUTE } })
  signUp(@Body() dto: SignUpDto) {
    return this.authService.signUp(dto);
  }

  /** Checks a code. Each code also locks after 5 wrong attempts. */
  @Post('verify-otp')
  @HttpCode(HttpStatus.OK)
  @UseGuards(EmailThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: ONE_MINUTE } })
  verifyOtp(@Body() dto: VerifyOtpDto) {
    return this.authService.verifyOtp(dto);
  }

  /** Google and GitHub sign-in. Only callable by the Next.js server. */
  @Post('provider')
  @HttpCode(HttpStatus.OK)
  @UseGuards(InternalSecretGuard)
  providerAuth(@Body() dto: ProviderAuthDto) {
    return this.authService.providerAuth(dto);
  }

  @Get('profile')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard)
  profile(@Req() req: { user: { sub: string; email: string; role: string } }) {
    return { id: req.user.sub, email: req.user.email, role: req.user.role };
  }
}
'@

Write-ProjectFile "src/auth/auth.service.ts" @'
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
import { UserDocument } from '../users/users.schema';
import { UsersService } from '../users/users.service';
import { ProviderAuthDto, SignInDto, SignUpDto, VerifyOtpDto } from './auth.dto';

const OTP_TTL_MS = 10 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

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

    const otp = this.generateOtp();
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

    const otp = this.generateOtp();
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

    // New account finishing sign-up
    const unverifiedUser = await this.usersService.findUnverified(email);
    if (unverifiedUser) {
      await this.checkOtp(unverifiedUser, otp);

      let referredById: string | undefined;
      if (unverifiedUser.referralCode) {
        const referrer = await this.usersService.findByReferralCode(unverifiedUser.referralCode);
        if (referrer) referredById = referrer._id.toString();
      }

      const user = await this.usersService.create(
        unverifiedUser.email,
        unverifiedUser.firstName,
        unverifiedUser.lastName,
        referredById,
      );
      user.isVerified = true;
      await user.save();

      await this.usersService.deleteUnverified(email);
      await this.usersService.recordDailyStreak(user._id.toString());
      return this.issueToken(user, true);
    }

    // Existing account signing in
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
      // Fill in a missing name from the Google or GitHub profile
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

  private generateOtp(): string {
    return randomInt(100000, 1000000).toString();
  }

  private async sendCode(email: string, otp: string): Promise<void> {
    try {
      await this.mailService.sendOtp(email, otp);
    } catch (error) {
      this.logger.error(`Could not send a code to ${email}`, (error as Error)?.stack);
      throw new ServiceUnavailableException("We couldn't send the email. Try again in a minute.");
    }
  }

  /** Checks a code and counts wrong attempts. Locks the code after 5 wrong tries. */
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
    const payload = {
      sub: user._id.toString(),
      email: user.email,
      role: user.role,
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
'@

Write-ProjectFile "src/mailer/mail.service.ts" @'
import { Injectable, Logger } from '@nestjs/common';
import * as nodemailer from 'nodemailer';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly appName = process.env.APP_NAME ?? 'AI-BBI';

  private readonly transporter = process.env.SMTP_HOST
    ? nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT ?? 587),
        secure: Number(process.env.SMTP_PORT) === 465,
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
      })
    : null;

  async sendOtp(email: string, otp: string): Promise<void> {
    if (!this.transporter) {
      // Local development without an email server: print the code once, clearly marked.
      if (process.env.NODE_ENV === 'production') {
        throw new Error('SMTP is not configured');
      }
      this.logger.warn(`SMTP is not configured. Development sign-in code for ${email}: ${otp}`);
      return;
    }

    await this.transporter.sendMail({
      from: process.env.SMTP_FROM,
      to: email,
      subject: `Your ${this.appName} sign-in code`,
      text: `Your ${this.appName} code is ${otp}. It expires in 10 minutes.\n\nIf you didn't ask for this code, you can ignore this email.`,
      html: `<p>Your ${this.appName} code is</p><p style="font-size:24px;font-weight:600;letter-spacing:4px">${otp}</p><p>It expires in 10 minutes.</p><p style="color:#5a6478">If you didn't ask for this code, you can ignore this email.</p>`,
    });
  }
}
'@

Write-ProjectFile "src/users/unverified-user.schema.ts" @'
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type UnverifiedUserDocument = HydratedDocument<UnverifiedUser>;

@Schema({ timestamps: true })
export class UnverifiedUser {
  @Prop({ required: true, unique: true })
  email: string;

  @Prop({ required: true })
  firstName: string;

  @Prop({ default: '' })
  lastName: string;

  @Prop({ required: true })
  otpHash: string;

  @Prop({ required: true })
  otpExpiresAt: Date;

  /** Wrong code attempts for the current code */
  @Prop({ default: 0 })
  otpAttempts: number;

  @Prop()
  referralCode?: string;

  @Prop({ default: 0 })
  resendCount: number;
}

export const UnverifiedUserSchema = SchemaFactory.createForClass(UnverifiedUser);
'@

Write-ProjectFile "src/users/users.schema.ts" @'
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';
import * as crypto from 'crypto';

export type UserDocument = HydratedDocument<User>;

export enum UserRole {
  STUDENT = 'STUDENT',
  INSTRUCTOR = 'INSTRUCTOR',
  ADMIN = 'ADMIN',
}

@Schema({ timestamps: true })
export class User {
  @Prop({ required: true, unique: true })
  email: string;

  @Prop()
  firstName?: string;

  @Prop()
  lastName?: string;

  @Prop({
    type: String,
    enum: Object.values(UserRole),
    default: UserRole.STUDENT,
    required: true,
  })
  role: UserRole;

  @Prop({ default: true })
  isActive: boolean;

  @Prop({ type: Types.ObjectId, ref: 'LearnerLevel' })
  levelId?: Types.ObjectId;

  @Prop({ default: false })
  onboardingCompleted: boolean;

  @Prop()
  lastLogin: Date;

  @Prop()
  lastOtpSentAt?: Date;

  @Prop({ default: false })
  isVerified: boolean;

  @Prop()
  otpHash?: string;

  @Prop()
  otpExpiresAt?: Date;

  /** Wrong code attempts for the current code */
  @Prop({ default: 0 })
  otpAttempts: number;

  @Prop({ unique: true, sparse: true })
  referralCode?: string;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  referredBy?: Types.ObjectId;

  @Prop({ default: 1 })
  streakCount: number;

  @Prop({ default: 1 })
  longestStreak: number;

  @Prop({ type: String, default: null })
  lastStreakDate?: string;

  @Prop({ type: [String], default: [] })
  streakHistory: string[];
}

export const UserSchema = SchemaFactory.createForClass(User);

// Give every new user a referral code and a 1-day streak
UserSchema.pre('save', async function (this: any) {
  if (this.isNew) {
    const today = new Date().toISOString().slice(0, 10);
    if (!this.referralCode) {
      this.referralCode = crypto.randomBytes(4).toString('hex').toUpperCase();
    }
    if (!this.lastStreakDate) {
      this.lastStreakDate = today;
    }
    if (!this.streakCount || this.streakCount < 1) {
      this.streakCount = 1;
    }
    if (!this.longestStreak || this.longestStreak < 1) {
      this.longestStreak = 1;
    }
    if (!this.streakHistory || this.streakHistory.length === 0) {
      this.streakHistory = [today];
    }
  }
});
'@

Write-ProjectFile "src/users/users.service.ts" @'
import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { UnverifiedUser, UnverifiedUserDocument } from './unverified-user.schema';
import { User, UserDocument, UserRole } from './users.schema';

@Injectable()
export class UsersService implements OnApplicationBootstrap {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(UnverifiedUser.name) private readonly unverifiedUserModel: Model<UnverifiedUserDocument>,
  ) {}

  /** Creates the first admin from DEFAULT_ADMIN_EMAIL if there is no admin yet. */
  async onApplicationBootstrap() {
    const adminExists = await this.userModel.exists({ role: UserRole.ADMIN });
    if (adminExists) return;

    const adminEmail = process.env.DEFAULT_ADMIN_EMAIL?.trim();
    if (!adminEmail) {
      this.logger.warn('No admin account exists and DEFAULT_ADMIN_EMAIL is not set, so none was created.');
      return;
    }

    const admin = new this.userModel({
      email: adminEmail,
      firstName: 'Super',
      lastName: 'Admin',
      role: UserRole.ADMIN,
      isVerified: true,
      isActive: true,
    });
    await admin.save();
    this.logger.log(`Created the first admin account: ${adminEmail}`);
  }

  async findOne(email: string): Promise<UserDocument | null> {
    return this.userModel.findOne({ email }).exec();
  }

  async findById(userId: string): Promise<UserDocument | null> {
    return this.userModel.findById(userId).exec();
  }

  async findByReferralCode(code: string): Promise<UserDocument | null> {
    return this.userModel.findOne({ referralCode: code.toUpperCase() }).exec();
  }

  async create(email: string, firstName?: string, lastName?: string, referredById?: string): Promise<UserDocument> {
    const today = new Date().toISOString().slice(0, 10);
    const user = new this.userModel({
      email,
      firstName,
      lastName,
      streakCount: 1,
      longestStreak: 1,
      lastStreakDate: today,
      streakHistory: [today],
      lastLogin: new Date(),
      ...(referredById ? { referredBy: new Types.ObjectId(referredById) } : {}),
    });
    return user.save();
  }

  async createOrUpdateUnverified(
    email: string,
    firstName: string,
    lastName: string,
    otpHash: string,
    otpExpiresAt: Date,
    referralCode?: string,
  ): Promise<UnverifiedUserDocument | null> {
    const setData: Record<string, unknown> = { firstName, lastName, otpHash, otpExpiresAt, otpAttempts: 0 };
    if (referralCode) setData.referralCode = referralCode;

    return this.unverifiedUserModel
      .findOneAndUpdate({ email }, { $set: setData, $inc: { resendCount: 1 } }, { upsert: true, returnDocument: 'after' })
      .exec();
  }

  async findUnverified(email: string): Promise<UnverifiedUserDocument | null> {
    return this.unverifiedUserModel.findOne({ email }).exec();
  }

  async deleteUnverified(email: string): Promise<void> {
    await this.unverifiedUserModel.deleteOne({ email }).exec();
  }

  async updateUserLevel(userId: string, levelId: string): Promise<UserDocument | null> {
    return this.userModel.findByIdAndUpdate(userId, { levelId, onboardingCompleted: true }, { new: true }).exec();
  }

  async markOnboardingComplete(userId: string): Promise<void> {
    await this.userModel.findByIdAndUpdate(userId, { $set: { onboardingCompleted: true } }).exec();
  }

  /**
   * Records today's visit for the streak. Consecutive days add one,
   * a gap resets the streak to 1. Dates are UTC.
   */
  async recordDailyStreak(userId: string): Promise<{
    streakCount: number;
    longestStreak: number;
    lastStreakDate: string;
    streakHistory: string[];
    isNewStreakToday: boolean;
  }> {
    const user = await this.userModel.findById(userId);
    if (!user) {
      return { streakCount: 0, longestStreak: 0, lastStreakDate: '', streakHistory: [], isNewStreakToday: false };
    }

    const now = new Date();
    const today = now.toISOString().slice(0, 10);
    const yesterday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1))
      .toISOString()
      .slice(0, 10);

    let isNewStreakToday = false;
    let streakCount = user.streakCount || 0;

    if (user.lastStreakDate === today) {
      if (streakCount < 1) streakCount = 1;
    } else if (user.lastStreakDate === yesterday) {
      streakCount += 1;
      isNewStreakToday = true;
    } else {
      streakCount = 1;
      isNewStreakToday = true;
    }

    const longestStreak = Math.max(user.longestStreak || 0, streakCount, 1);
    const streakHistory = Array.isArray(user.streakHistory) ? [...user.streakHistory] : [];
    if (!streakHistory.includes(today)) streakHistory.push(today);
    if (streakHistory.length > 30) streakHistory.splice(0, streakHistory.length - 30);

    user.streakCount = streakCount;
    user.longestStreak = longestStreak;
    user.lastStreakDate = today;
    user.streakHistory = streakHistory;
    user.lastLogin = now;
    await user.save();

    return { streakCount, longestStreak, lastStreakDate: today, streakHistory, isNewStreakToday };
  }

  async getDailyStreak(userId: string) {
    return this.recordDailyStreak(userId);
  }
}
'@

Write-ProjectFile "src/users/users.controller.ts" @'
import { Controller, Get, HttpCode, HttpStatus, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { UsersService } from './users.service';

@UseGuards(AuthGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  /** GET /users/me - the signed-in user's profile, referral code and streak */
  @Get('me')
  @HttpCode(HttpStatus.OK)
  async getMe(@Req() req: any) {
    const streakData = await this.usersService.recordDailyStreak(req.user.sub);
    const user = await this.usersService.findById(req.user.sub);
    if (!user) return null;
    return {
      _id: user._id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
      referralCode: user.referralCode,
      streakCount: streakData.streakCount,
      longestStreak: streakData.longestStreak,
      lastStreakDate: streakData.lastStreakDate,
      streakHistory: streakData.streakHistory,
      onboardingCompleted: user.onboardingCompleted,
      isVerified: user.isVerified,
      createdAt: (user as any).createdAt,
    };
  }

  /** POST /users/me/onboarding-complete - called when a learner finishes or skips onboarding */
  @Post('me/onboarding-complete')
  @HttpCode(HttpStatus.OK)
  async completeOnboarding(@Req() req: any) {
    await this.usersService.markOnboardingComplete(req.user.sub);
    return { onboardingCompleted: true };
  }

  @Get('streak')
  @HttpCode(HttpStatus.OK)
  getStreak(@Req() req: any) {
    return this.usersService.getDailyStreak(req.user.sub);
  }

  @Post('streak')
  @HttpCode(HttpStatus.OK)
  recordStreak(@Req() req: any) {
    return this.usersService.recordDailyStreak(req.user.sub);
  }
}
'@

Write-Host ""
Write-Host "Done. Add the new .env values, then run: npm run start:dev"


# AI-BBI - Phase 0, backend script 2 of 3: payments, enrollments, progress
$ErrorActionPreference = "Stop"
$root = (Get-Location).Path
if (-not (Test-Path -LiteralPath (Join-Path $root "nest-cli.json"))) { throw "Run this from your BACKEND project root (the folder with nest-cli.json)." }
$utf8 = New-Object System.Text.UTF8Encoding $false
function Write-ProjectFile([string]$RelativePath, [string]$Content) {
  $full = [System.IO.Path]::Combine($root, $RelativePath)
  [System.IO.Directory]::CreateDirectory([System.IO.Path]::GetDirectoryName($full)) | Out-Null
  [System.IO.File]::WriteAllText($full, ($Content -replace "`r`n", "`n") + "`n", $utf8)
  Write-Host "  wrote $RelativePath"
}
Write-Host "Phase 0 backend 2: payments, enrollments, progress"

Write-ProjectFile "src/config/configuration.ts" @'
export default () => ({
  appName: process.env.APP_NAME ?? 'AI-BBI',
  frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:3000',
  /** Shared with the Next.js server. Required for Google and GitHub sign-in. */
  internalApiSecret: process.env.INTERNAL_API_SECRET,
  /** Percentage of a referred learner's first purchase paid to the referrer */
  referralRewardPercent: Number(process.env.REFERRAL_REWARD_PERCENT ?? 10),
  database: {
    uri: process.env.MONGODB_URI,
  },
  jwt: {
    secret: process.env.JWT_SECRET,
    expiresIn: process.env.JWT_EXPIRES_IN,
  },
  openai: {
    apiKey: process.env.OPENAI_API_KEY,
  },
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME,
    apiKey: process.env.CLOUDINARY_API_KEY,
    apiSecret: process.env.CLOUDINARY_API_SECRET,
  },
  paystack: {
    secretKey: process.env.PAYSTACK_SECRET_KEY,
  },
});
'@

Write-ProjectFile "src/payments/payment.schema.ts" @'
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type PaymentDocument = HydratedDocument<Payment>;

export enum PaymentType {
  COURSE = 'course',
}

export enum PaymentStatus {
  /** Checkout started, not paid yet */
  PENDING = 'pending',
  SUCCESS = 'success',
  FAILED = 'failed',
}

@Schema({ timestamps: true })
export class Payment {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Course', default: null })
  courseId: Types.ObjectId;

  @Prop({
    type: String,
    enum: Object.values(PaymentType),
    default: PaymentType.COURSE,
    required: true,
  })
  type: PaymentType;

  @Prop({ required: true, unique: true, trim: true })
  reference: string;

  /** Expected price while pending, amount actually paid once successful (in naira) */
  @Prop({ type: Number, required: true })
  amount: number;

  @Prop({ default: 'NGN' })
  currency: string;

  @Prop({
    type: String,
    enum: Object.values(PaymentStatus),
    default: PaymentStatus.PENDING,
  })
  status: PaymentStatus;

  @Prop()
  paidAt?: Date;
}

export const PaymentSchema = SchemaFactory.createForClass(Payment);
PaymentSchema.index({ userId: 1, createdAt: -1 });
PaymentSchema.index({ status: 1, createdAt: -1 });
'@

Write-ProjectFile "src/payments/payments.service.ts" @'
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Payment, PaymentDocument, PaymentStatus, PaymentType } from './payment.schema';

const oid = (id: string) => new Types.ObjectId(id);

@Injectable()
export class PaymentsService {
  constructor(@InjectModel(Payment.name) private readonly paymentModel: Model<PaymentDocument>) {}

  findByReference(reference: string): Promise<PaymentDocument | null> {
    return this.paymentModel.findOne({ reference }).exec();
  }

  /** Recorded when checkout starts, so the amount and buyer can be checked later. */
  createPending(userId: string, courseId: string, reference: string, amount: number): Promise<PaymentDocument> {
    return this.paymentModel.create({
      userId: oid(userId),
      courseId: oid(courseId),
      type: PaymentType.COURSE,
      reference,
      amount,
      currency: 'NGN',
      status: PaymentStatus.PENDING,
    });
  }

  /**
   * Marks a payment as paid. Returns true only for the call that actually changed it,
   * so follow-up work (like referral rewards) runs exactly once even if the redirect
   * and the webhook arrive at the same time.
   */
  async markSuccessful(reference: string, amountPaid: number): Promise<boolean> {
    const previous = await this.paymentModel
      .findOneAndUpdate(
        { reference, status: { $ne: PaymentStatus.SUCCESS } },
        { $set: { status: PaymentStatus.SUCCESS, amount: amountPaid, paidAt: new Date() } },
      )
      .exec();
    return previous !== null;
  }

  /** For payments started before pending records existed. Returns true if newly recorded. */
  async recordSuccessful(userId: string, courseId: string, reference: string, amountPaid: number): Promise<boolean> {
    try {
      await this.paymentModel.create({
        userId: oid(userId),
        courseId: oid(courseId),
        type: PaymentType.COURSE,
        reference,
        amount: amountPaid,
        currency: 'NGN',
        status: PaymentStatus.SUCCESS,
        paidAt: new Date(),
      });
      return true;
    } catch (error) {
      if ((error as { code?: number }).code === 11000) return false;
      throw error;
    }
  }

  async markFailed(reference: string): Promise<void> {
    await this.paymentModel.updateOne({ reference, status: PaymentStatus.PENDING }, { $set: { status: PaymentStatus.FAILED } }).exec();
  }

  countSuccessful(userId: string): Promise<number> {
    return this.paymentModel.countDocuments({ userId: oid(userId), status: PaymentStatus.SUCCESS }).exec();
  }

  /** A learner's payments, most recent first. Unfinished checkouts are left out. */
  getMyPayments(userId: string): Promise<PaymentDocument[]> {
    return this.paymentModel
      .find({ userId: oid(userId), status: { $in: [PaymentStatus.SUCCESS, PaymentStatus.FAILED] } })
      .populate('courseId', 'title thumbnail')
      .sort({ createdAt: -1 })
      .exec();
  }

  /** Every payment on the platform, for admins. */
  getAllPayments(): Promise<PaymentDocument[]> {
    return this.paymentModel
      .find()
      .populate('userId', 'firstName lastName email')
      .populate('courseId', 'title')
      .sort({ createdAt: -1 })
      .exec();
  }
}
'@

Write-ProjectFile "src/rewards/reward.schema.ts" @'
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type RewardDocument = HydratedDocument<Reward>;

export enum RewardType {
  REFERRAL = 'referral',
  DAILY_LOGIN = 'daily_login',
}

export enum RewardStatus {
  PENDING = 'pending',
  CREDITED = 'credited',
}

@Schema({ timestamps: true })
export class Reward {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({
    type: String,
    enum: Object.values(RewardType),
    required: true,
  })
  type: RewardType;

  @Prop({ type: Number, required: true, default: 0 })
  amount: number;

  @Prop({ type: String, required: true })
  description: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', default: null })
  referredUserId?: Types.ObjectId;

  @Prop({
    type: String,
    enum: Object.values(RewardStatus),
    default: RewardStatus.CREDITED,
  })
  status: RewardStatus;
}

export const RewardSchema = SchemaFactory.createForClass(Reward);
RewardSchema.index({ userId: 1, createdAt: -1 });
// A referred learner can only ever earn their referrer one referral reward.
RewardSchema.index(
  { referredUserId: 1, type: 1 },
  { unique: true, partialFilterExpression: { type: RewardType.REFERRAL } },
);
'@

Write-ProjectFile "src/rewards/rewards.service.ts" @'
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Reward, RewardDocument, RewardStatus, RewardType } from './reward.schema';

@Injectable()
export class RewardsService {
  constructor(@InjectModel(Reward.name) private readonly rewardModel: Model<RewardDocument>) {}

  /**
   * Credits the referrer. A unique index guarantees this can only happen once
   * per referred learner; a second attempt throws a duplicate-key error.
   */
  creditReferralReward(referrerId: string, referredUserId: string, amount: number, percent = 10): Promise<RewardDocument> {
    return this.rewardModel.create({
      userId: new Types.ObjectId(referrerId),
      type: RewardType.REFERRAL,
      amount,
      description: `${percent}% of a referred learner's first course purchase`,
      referredUserId: new Types.ObjectId(referredUserId),
      status: RewardStatus.CREDITED,
    });
  }

  async referralRewardExists(referrerId: string, referredUserId: string): Promise<boolean> {
    const existing = await this.rewardModel.exists({
      userId: new Types.ObjectId(referrerId),
      type: RewardType.REFERRAL,
      referredUserId: new Types.ObjectId(referredUserId),
    });
    return Boolean(existing);
  }

  getUserRewards(userId: string): Promise<RewardDocument[]> {
    return this.rewardModel
      .find({ userId: new Types.ObjectId(userId) })
      .populate('referredUserId', 'firstName lastName email')
      .sort({ createdAt: -1 })
      .exec();
  }

  async getRewardSummary(userId: string): Promise<{ totalEarned: number; rewardCount: number; rewards: RewardDocument[] }> {
    const rewards = await this.getUserRewards(userId);
    const totalEarned = rewards.reduce((sum, reward) => sum + (reward.amount || 0), 0);
    return { totalEarned, rewardCount: rewards.length, rewards };
  }
}
'@

Write-ProjectFile "src/enrollments/enrollments.controller.ts" @'
import { BadRequestException, Body, Controller, Get, Headers, HttpCode, HttpStatus, Param, Post, Req, UseGuards } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { AuthGuard } from '../auth/auth.guard';
import { EnrollmentsService } from './enrollments.service';

@UseGuards(AuthGuard)
@Controller('enrollments')
export class EnrollmentsController {
  constructor(private readonly enrollmentsService: EnrollmentsService) {}

  /** Enroll in a free course */
  @Post(':courseId')
  @HttpCode(HttpStatus.CREATED)
  enroll(@Req() req: any, @Param('courseId') courseId: string) {
    return this.enrollmentsService.enroll(req.user.sub, courseId);
  }

  /** Start a Paystack checkout. The return address is built on the server. */
  @Post(':courseId/initialize')
  @HttpCode(HttpStatus.OK)
  initializePayment(@Req() req: any, @Param('courseId') courseId: string) {
    return this.enrollmentsService.initializePayment(req.user.sub, req.user.email, courseId);
  }

  /** Confirm a payment after Paystack redirects back */
  @Post(':courseId/verify')
  @HttpCode(HttpStatus.OK)
  verifyAndEnroll(@Req() req: any, @Param('courseId') courseId: string, @Body('reference') reference: string) {
    if (!reference) {
      throw new BadRequestException('Payment reference is required');
    }
    return this.enrollmentsService.verifyAndEnroll(req.user.sub, courseId, reference);
  }

  @Get()
  @HttpCode(HttpStatus.OK)
  findMyEnrollments(@Req() req: any) {
    return this.enrollmentsService.findMyEnrollments(req.user.sub);
  }

  @Get(':courseId')
  @HttpCode(HttpStatus.OK)
  findByCourse(@Req() req: any, @Param('courseId') courseId: string) {
    return this.enrollmentsService.findByCourse(req.user.sub, courseId);
  }

  @Post(':courseId/lessons/:lessonId/complete')
  @HttpCode(HttpStatus.OK)
  markLessonComplete(@Req() req: any, @Param('courseId') courseId: string, @Param('lessonId') lessonId: string) {
    return this.enrollmentsService.markLessonComplete(req.user.sub, courseId, lessonId);
  }
}

/** Paystack calls this directly. Set it in your Paystack dashboard as <backend-url>/webhook/paystack */
@Controller('webhook')
export class EnrollmentsWebhookController {
  constructor(private readonly enrollmentsService: EnrollmentsService) {}

  @Post('paystack')
  @HttpCode(HttpStatus.OK)
  handlePaystackWebhook(@Headers('x-paystack-signature') signature: string, @Req() req: RawBodyRequest<Request>) {
    if (!signature) {
      throw new BadRequestException('Missing signature');
    }
    return this.enrollmentsService.handlePaystackWebhook(signature, req);
  }
}
'@

Write-ProjectFile "src/enrollments/enrollments.service.ts" @'
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import axios from 'axios';
import { createHmac, timingSafeEqual } from 'crypto';
import type { Request } from 'express';
import { Model, Types } from 'mongoose';
import { Assessment } from '../assessments/assessment.schema';
import { QuizAttempt } from '../assessments/quiz-attempt.schema';
import { Course } from '../courses/course.schema';
import { EligibilityService } from '../eligibility/eligibility.service';
import { Lesson } from '../lessons/lesson.schema';
import { PaymentStatus } from '../payments/payment.schema';
import { PaymentsService } from '../payments/payments.service';
import { RewardsService } from '../rewards/rewards.service';
import { SkillMasteryService } from '../skill-mastery/skill-mastery.service';
import { UsersService } from '../users/users.service';
import { Enrollment, EnrollmentDocument, EnrollmentStatus } from './enrollment.schema';

const oid = (id: string) => new Types.ObjectId(id);

interface PaystackTransaction {
  status: string;
  reference: string;
  /** In kobo */
  amount: number;
  currency: string;
  metadata?: { userId?: string; courseId?: string } | string | null;
}

@Injectable()
export class EnrollmentsService {
  private readonly logger = new Logger(EnrollmentsService.name);

  constructor(
    @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<EnrollmentDocument>,
    @InjectModel(Course.name) private readonly courseModel: Model<any>,
    @InjectModel(Lesson.name) private readonly lessonModel: Model<any>,
    @InjectModel(Assessment.name) private readonly assessmentModel: Model<any>,
    @InjectModel(QuizAttempt.name) private readonly quizAttemptModel: Model<any>,
    private readonly paymentsService: PaymentsService,
    private readonly rewardsService: RewardsService,
    private readonly usersService: UsersService,
    private readonly configService: ConfigService,
    private readonly eligibilityService: EligibilityService,
    private readonly skillMasteryService: SkillMasteryService,
  ) {}

  // ---------------------------------------------------------------------------
  // Enrolling
  // ---------------------------------------------------------------------------

  /** Free courses only. Paid courses go through initializePayment. */
  async enroll(userId: string, courseId: string): Promise<EnrollmentDocument> {
    const course = await this.courseModel.findOne({ _id: oid(courseId), isPublished: true }).exec();
    if (!course) throw new NotFoundException('This course is not available.');

    const existing = await this.findEnrollment(userId, courseId);
    if (existing) return existing;

    if (course.price > 0) {
      throw new BadRequestException('This course needs payment before you can enroll.');
    }
    await this.assertEligible(userId, courseId);
    return this.ensureEnrollment(userId, courseId);
  }

  async initializePayment(userId: string, email: string, courseId: string) {
    const course = await this.courseModel.findOne({ _id: oid(courseId), isPublished: true }).exec();
    if (!course) throw new NotFoundException('This course is not available.');
    if (!(course.price > 0)) throw new BadRequestException('This course is free. Enroll without paying.');
    if (await this.findEnrollment(userId, courseId)) {
      throw new BadRequestException("You're already enrolled in this course.");
    }
    await this.assertEligible(userId, courseId);

    const frontendUrl = (this.configService.get<string>('frontendUrl') ?? 'http://localhost:3000').replace(/\/$/, '');
    let checkout: { authorization_url: string; reference: string };
    try {
      const response = await axios.post(
        'https://api.paystack.co/transaction/initialize',
        {
          email,
          amount: Math.round(course.price * 100),
          currency: 'NGN',
          callback_url: `${frontendUrl}/learn/${courseId}`,
          metadata: { userId, courseId },
        },
        { headers: { Authorization: `Bearer ${this.paystackKey()}`, 'Content-Type': 'application/json' } },
      );
      if (!response.data?.status) throw new Error(response.data?.message ?? 'Paystack refused the request');
      checkout = response.data.data;
    } catch (error: any) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw new BadRequestException(`The payment page didn't open: ${error.response?.data?.message ?? error.message}`);
    }

    await this.paymentsService.createPending(userId, courseId, checkout.reference, course.price);
    return { authorization_url: checkout.authorization_url, reference: checkout.reference };
  }

  /** Called when Paystack redirects the learner back. */
  async verifyAndEnroll(userId: string, courseId: string, reference: string): Promise<EnrollmentDocument> {
    const payment = await this.paymentsService.findByReference(reference);
    if (payment && (payment.userId.toString() !== userId || String(payment.courseId) !== courseId)) {
      throw new ForbiddenException('This payment belongs to a different purchase.');
    }
    if (payment?.status === PaymentStatus.SUCCESS) {
      return this.ensureEnrollment(userId, courseId);
    }

    const transaction = await this.fetchTransaction(reference);
    return this.completePayment(transaction, { userId, courseId });
  }

  async handlePaystackWebhook(signature: string, req: RawBodyRequest<Request>) {
    const secretKey = this.paystackKey();
    if (!req.rawBody) throw new BadRequestException('Missing request body');

    const expected = createHmac('sha512', secretKey).update(req.rawBody).digest('hex');
    if (!this.safeEqual(expected, signature)) {
      throw new BadRequestException('Invalid signature');
    }

    const body = req.body as { event?: string; data?: PaystackTransaction };
    if (body.event !== 'charge.success' || !body.data) {
      return { status: 'ignored' };
    }

    try {
      await this.completePayment(body.data);
    } catch (error) {
      // Answer 200 anyway so Paystack doesn't retry a payment we have deliberately rejected.
      this.logger.warn(`Webhook payment ${body.data.reference} was not applied: ${(error as Error).message}`);
      return { status: 'rejected' };
    }
    return { status: 'success' };
  }

  // ---------------------------------------------------------------------------
  // Reading enrollments and progress
  // ---------------------------------------------------------------------------

  async findMyEnrollments(userId: string): Promise<EnrollmentDocument[]> {
    const enrollments = await this.enrollmentModel
      .find({ userId: oid(userId) })
      .populate('courseId')
      .sort({ enrolledAt: -1 })
      .exec();
    // Leave out enrollments whose course has been deleted
    return enrollments.filter((enrollment) => Boolean(enrollment.courseId));
  }

  async findByCourse(userId: string, courseId: string): Promise<EnrollmentDocument> {
    const enrollment = await this.findEnrollment(userId, courseId);
    if (!enrollment) throw new NotFoundException("You're not enrolled in this course.");
    return enrollment;
  }

  async markLessonComplete(userId: string, courseId: string, lessonId: string): Promise<EnrollmentDocument> {
    const enrollment = await this.findByCourse(userId, courseId);

    // The lesson must be a published lesson of this course
    const lesson = await this.lessonModel.findOne({ _id: oid(lessonId), courseId: oid(courseId), isPublished: true }).exec();
    if (!lesson) {
      throw new NotFoundException('This lesson is not part of the course.');
    }

    // A required quiz must be passed first
    if (lesson.assessmentId) {
      const assessment = await this.assessmentModel.findById(lesson.assessmentId).exec();
      if (assessment && assessment.isRequired && assessment.questions?.length > 0) {
        const passedAttempt = await this.quizAttemptModel
          .exists({ assessmentId: assessment._id, userId: oid(userId), passed: true })
          .exec();
        if (!passedAttempt) {
          throw new BadRequestException('Pass the quiz before completing this lesson.');
        }
      }
    }

    if (!enrollment.completedLessons.some((id) => id.toString() === lessonId)) {
      enrollment.completedLessons.push(oid(lessonId));
    }

    await this.recalculateProgress(enrollment, courseId, userId);
    await enrollment.save();
    return enrollment;
  }

  // ---------------------------------------------------------------------------
  // Helpers
  // ---------------------------------------------------------------------------

  /** Progress counts only lessons that are published and still exist. */
  private async recalculateProgress(enrollment: EnrollmentDocument, courseId: string, userId: string): Promise<void> {
    const published = await this.lessonModel.find({ courseId: oid(courseId), isPublished: true }).select('_id').lean().exec();
    const publishedIds = new Set(published.map((lesson: { _id: Types.ObjectId }) => lesson._id.toString()));
    const completedCount = enrollment.completedLessons.filter((id) => publishedIds.has(id.toString())).length;
    const total = publishedIds.size;

    const alreadyCompleted = enrollment.status === EnrollmentStatus.COMPLETED;
    if (alreadyCompleted) {
      enrollment.progressPercentage = 100;
      return;
    }

    enrollment.progressPercentage = total > 0 ? Math.round((completedCount / total) * 100) : 0;

    if (total > 0 && completedCount >= total) {
      enrollment.status = EnrollmentStatus.COMPLETED;
      enrollment.progressPercentage = 100;

      const course = await this.courseModel.findById(courseId).select('grantedSkills').lean().exec();
      const grantedSkillIds = ((course?.grantedSkills ?? []) as Types.ObjectId[]).map((id) => id.toString());
      await this.skillMasteryService.grantSkillsOnCourseCompletion(userId, courseId, grantedSkillIds);
    }
  }

  /** Checks a Paystack transaction and, only if everything matches, records it and enrolls the learner. */
  private async completePayment(
    transaction: PaystackTransaction,
    expected?: { userId: string; courseId: string },
  ): Promise<EnrollmentDocument> {
    const metadata = this.readMetadata(transaction.metadata);
    const userId = metadata.userId;
    const courseId = metadata.courseId;
    if (!userId || !courseId) {
      throw new BadRequestException('This payment is missing its course details.');
    }
    if (expected && (expected.userId !== userId || expected.courseId !== courseId)) {
      throw new ForbiddenException('This payment belongs to a different purchase.');
    }

    const payment = await this.paymentsService.findByReference(transaction.reference);
    if (payment && (payment.userId.toString() !== userId || String(payment.courseId) !== courseId)) {
      throw new ForbiddenException('This payment belongs to a different purchase.');
    }

    if (transaction.status !== 'success') {
      if (payment) await this.paymentsService.markFailed(transaction.reference);
      throw new BadRequestException("The payment didn't go through.");
    }
    if (transaction.currency !== 'NGN') {
      throw new BadRequestException('This payment was made in the wrong currency.');
    }

    let expectedKobo: number;
    if (payment) {
      expectedKobo = Math.round(payment.amount * 100);
    } else {
      const course = await this.courseModel.findById(courseId).exec();
      if (!course) throw new NotFoundException('This course no longer exists.');
      expectedKobo = Math.round(course.price * 100);
    }
    if (transaction.amount < expectedKobo) {
      throw new BadRequestException('The amount paid is less than the course price.');
    }

    const amountPaid = transaction.amount / 100;
    const newlyCompleted = payment
      ? await this.paymentsService.markSuccessful(transaction.reference, amountPaid)
      : await this.paymentsService.recordSuccessful(userId, courseId, transaction.reference, amountPaid);

    const enrollment = await this.ensureEnrollment(userId, courseId);
    if (newlyCompleted) {
      await this.handleReferralReward(userId, amountPaid);
    }
    return enrollment;
  }

  private async fetchTransaction(reference: string): Promise<PaystackTransaction> {
    try {
      const response = await axios.get(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
        headers: { Authorization: `Bearer ${this.paystackKey()}` },
      });
      return response.data.data as PaystackTransaction;
    } catch (error: any) {
      if (error instanceof ServiceUnavailableException) throw error;
      throw new BadRequestException(`The payment couldn't be checked: ${error.response?.data?.message ?? error.message}`);
    }
  }

  private readMetadata(raw: PaystackTransaction['metadata']): { userId?: string; courseId?: string } {
    if (!raw) return {};
    if (typeof raw === 'string') {
      try {
        return JSON.parse(raw);
      } catch {
        return {};
      }
    }
    return raw;
  }

  private paystackKey(): string {
    const key = this.configService.get<string>('paystack.secretKey');
    if (!key) throw new ServiceUnavailableException('Payments are not configured yet.');
    return key;
  }

  private safeEqual(a: string, b: string): boolean {
    const left = Buffer.from(a);
    const right = Buffer.from(b);
    return left.length === right.length && timingSafeEqual(left, right);
  }

  private findEnrollment(userId: string, courseId: string): Promise<EnrollmentDocument | null> {
    return this.enrollmentModel.findOne({ userId: oid(userId), courseId: oid(courseId) }).exec();
  }

  /** Creates the enrollment if it doesn't exist. Safe if called twice at the same moment. */
  private async ensureEnrollment(userId: string, courseId: string): Promise<EnrollmentDocument> {
    const existing = await this.findEnrollment(userId, courseId);
    if (existing) return existing;
    try {
      return await this.enrollmentModel.create({
        userId: oid(userId),
        courseId: oid(courseId),
        progressPercentage: 0,
        completedLessons: [],
      });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        const created = await this.findEnrollment(userId, courseId);
        if (created) return created;
      }
      throw error;
    }
  }

  private async assertEligible(userId: string, courseId: string): Promise<void> {
    const eligibility = await this.eligibilityService.canEnroll(userId, courseId);
    if (!eligibility.allowed) {
      throw new ForbiddenException({
        message: "You haven't mastered the skills this course needs yet.",
        missingSkills: eligibility.missingSkills,
      });
    }
  }

  /** Pays the referrer once, on the referred learner's first successful purchase. */
  private async handleReferralReward(userId: string, amountPaid: number): Promise<void> {
    try {
      if ((await this.paymentsService.countSuccessful(userId)) !== 1) return;

      const user = await this.usersService.findById(userId);
      if (!user?.referredBy) return;

      const percent = this.configService.get<number>('referralRewardPercent') ?? 10;
      const reward = Math.round(amountPaid * percent) / 100;
      if (reward <= 0) return;

      await this.rewardsService.creditReferralReward(user.referredBy.toString(), userId, reward, percent);
    } catch (error) {
      if ((error as { code?: number }).code === 11000) return; // already credited
      this.logger.error('Referral reward failed', (error as Error)?.stack);
    }
  }
}
'@

Write-Host ""
Write-Host "Done. Restart with: npm run start:dev"


# AI-BBI - Phase 0, backend script 3 of 3: lesson access, skill check, delete cleanup
$ErrorActionPreference = "Stop"
$root = (Get-Location).Path
if (-not (Test-Path -LiteralPath (Join-Path $root "nest-cli.json"))) { throw "Run this from your BACKEND project root (the folder with nest-cli.json)." }
$utf8 = New-Object System.Text.UTF8Encoding $false
function Write-ProjectFile([string]$RelativePath, [string]$Content) {
  $full = [System.IO.Path]::Combine($root, $RelativePath)
  [System.IO.Directory]::CreateDirectory([System.IO.Path]::GetDirectoryName($full)) | Out-Null
  [System.IO.File]::WriteAllText($full, ($Content -replace "`r`n", "`n") + "`n", $utf8)
  Write-Host "  wrote $RelativePath"
}
Write-Host "Phase 0 backend 3: lesson access, skill check, delete cleanup"

# ---------------------------------------------------------------- Courses
Write-ProjectFile "src/courses/courses.module.ts" @'
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Assessment, AssessmentSchema } from '../assessments/assessment.schema';
import { QuizAttempt, QuizAttemptSchema } from '../assessments/quiz-attempt.schema';
import { Enrollment, EnrollmentSchema } from '../enrollments/enrollment.schema';
import { LearnerLevelsModule } from '../learner-levels/learner-levels.module';
import { Lesson, LessonSchema } from '../lessons/lesson.schema';
import { PlacementQuestion, PlacementQuestionSchema } from '../placement-questions/placement-question.schema';
import { Section, SectionSchema } from '../sections/section.schema';
import { Course, CourseSchema } from './course.schema';
import { CoursesController } from './courses.controller';
import { CoursesService } from './courses.service';
import { StudentCoursesController } from './student-courses.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Course.name, schema: CourseSchema },
      { name: Section.name, schema: SectionSchema },
      { name: Lesson.name, schema: LessonSchema },
      { name: Assessment.name, schema: AssessmentSchema },
      { name: PlacementQuestion.name, schema: PlacementQuestionSchema },
      { name: QuizAttempt.name, schema: QuizAttemptSchema },
      { name: Enrollment.name, schema: EnrollmentSchema },
    ]),
    LearnerLevelsModule,
  ],
  providers: [CoursesService],
  controllers: [CoursesController, StudentCoursesController],
  exports: [CoursesService],
})
export class CoursesModule {}
'@

Write-ProjectFile "src/courses/courses.service.ts" @'
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { v2 as cloudinary } from 'cloudinary';
import { Model, Types } from 'mongoose';
import { Assessment } from '../assessments/assessment.schema';
import { QuizAttempt } from '../assessments/quiz-attempt.schema';
import { Enrollment } from '../enrollments/enrollment.schema';
import { LearnerLevelsService } from '../learner-levels/learner-levels.service';
import { Lesson } from '../lessons/lesson.schema';
import { PlacementQuestion } from '../placement-questions/placement-question.schema';
import { Section } from '../sections/section.schema';
import { Course, CourseDocument } from './course.schema';
import { CreateCourseDto, ReorderItemDto, UpdateCourseDto } from './courses.dto';

const oid = (id: string) => new Types.ObjectId(id);
const STAFF_ROLES = ['ADMIN', 'INSTRUCTOR'];

@Injectable()
export class CoursesService {
  constructor(
    @InjectModel(Course.name) private readonly courseModel: Model<CourseDocument>,
    @InjectModel(Section.name) private readonly sectionModel: Model<any>,
    @InjectModel(Lesson.name) private readonly lessonModel: Model<any>,
    @InjectModel(Assessment.name) private readonly assessmentModel: Model<any>,
    @InjectModel(PlacementQuestion.name) private readonly questionModel: Model<any>,
    @InjectModel(QuizAttempt.name) private readonly attemptModel: Model<any>,
    @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<any>,
    private readonly levelsService: LearnerLevelsService,
    private readonly configService: ConfigService,
  ) {
    cloudinary.config({
      cloud_name: this.configService.get<string>('cloudinary.cloudName'),
      api_key: this.configService.get<string>('cloudinary.apiKey'),
      api_secret: this.configService.get<string>('cloudinary.apiSecret'),
    });
  }

  private findPopulated(id: Types.ObjectId | string) {
    return this.courseModel
      .findById(id)
      .populate('levelId', 'name')
      .populate('requiredSkills', 'name category')
      .populate('grantedSkills', 'name category');
  }

  async findAll(levelId?: string): Promise<CourseDocument[]> {
    const filter: Record<string, unknown> = {};
    if (levelId) filter.levelId = oid(levelId);
    return this.courseModel
      .find(filter)
      .populate('levelId', 'name')
      .populate('requiredSkills', 'name category')
      .populate('grantedSkills', 'name category')
      .sort({ order: 1 })
      .exec();
  }

  async findOne(id: string): Promise<CourseDocument> {
    const course = await this.findPopulated(id).exec();
    if (!course) throw new NotFoundException('This course does not exist.');
    return course;
  }

  async findPublished(levelId?: string): Promise<CourseDocument[]> {
    const filter: Record<string, unknown> = { isPublished: true };
    if (levelId) filter.levelId = oid(levelId);
    return this.courseModel
      .find(filter)
      .populate('levelId', 'name')
      .populate('requiredSkills', 'name category')
      .populate('grantedSkills', 'name category')
      .sort({ order: 1 })
      .exec();
  }

  /**
   * A course a learner may open: any published course, or an unpublished one they
   * are already enrolled in (so unpublishing never locks out paying learners).
   * Admins and instructors can open any course.
   */
  async findForLearner(id: string, userId: string, role?: string): Promise<CourseDocument> {
    const course = await this.findPopulated(id).exec();
    if (!course) throw new NotFoundException('This course is not available.');
    if (course.isPublished || (role && STAFF_ROLES.includes(role))) return course;

    const enrolled = await this.enrollmentModel.exists({ userId: oid(userId), courseId: course._id });
    if (!enrolled) throw new NotFoundException('This course is not available.');
    return course;
  }

  async create(dto: CreateCourseDto): Promise<CourseDocument> {
    const level = await this.levelsService.findOne(dto.levelId);
    if (!level.isActive) throw new BadRequestException('That level is inactive. Choose an active level.');

    const course = await this.courseModel.create({
      ...dto,
      levelId: oid(dto.levelId),
      requiredSkills: (dto.requiredSkills ?? []).map(oid),
      grantedSkills: (dto.grantedSkills ?? []).map(oid),
    });
    return (await this.findPopulated(course._id).exec()) as CourseDocument;
  }

  async update(id: string, dto: UpdateCourseDto): Promise<CourseDocument> {
    const existing = await this.courseModel.findById(id).select('levelId').exec();
    if (!existing) throw new NotFoundException('This course does not exist.');

    const updateData: Record<string, unknown> = { ...dto };
    if (dto.levelId) {
      // Only check the level when it actually changes, so courses in a level that was
      // later deactivated can still be edited.
      if (dto.levelId !== existing.levelId?.toString()) {
        const level = await this.levelsService.findOne(dto.levelId);
        if (!level.isActive) throw new BadRequestException('That level is inactive. Choose an active level.');
      }
      updateData.levelId = oid(dto.levelId);
    }
    if (dto.requiredSkills) updateData.requiredSkills = dto.requiredSkills.map(oid);
    if (dto.grantedSkills) updateData.grantedSkills = dto.grantedSkills.map(oid);

    await this.courseModel.findByIdAndUpdate(id, { $set: updateData }, { runValidators: true }).exec();
    return (await this.findPopulated(id).exec()) as CourseDocument;
  }

  /**
   * Deletes a course and all of its content. Courses with enrolled learners can't be
   * deleted, so learner progress and payment history are never lost. Unpublish instead.
   */
  async remove(id: string): Promise<void> {
    const course = await this.courseModel.findById(id).exec();
    if (!course) throw new NotFoundException('This course does not exist.');

    const learners = await this.enrollmentModel.countDocuments({ courseId: course._id }).exec();
    if (learners > 0) {
      throw new BadRequestException(
        `${learners} learner${learners === 1 ? ' is' : 's are'} enrolled in this course. Unpublish it instead, so their progress and payment records are kept.`,
      );
    }

    const assessments = await this.assessmentModel.find({ courseId: course._id }).select('_id').lean().exec();
    const assessmentIds = assessments.map((assessment: { _id: Types.ObjectId }) => assessment._id);
    if (assessmentIds.length) {
      await this.questionModel.deleteMany({ assessmentId: { $in: assessmentIds } }).exec();
      await this.attemptModel.deleteMany({ assessmentId: { $in: assessmentIds } }).exec();
      await this.assessmentModel.deleteMany({ _id: { $in: assessmentIds } }).exec();
    }
    await this.lessonModel.deleteMany({ courseId: course._id }).exec();
    await this.sectionModel.deleteMany({ courseId: course._id }).exec();
    await this.courseModel.findByIdAndDelete(id).exec();
  }

  async togglePublish(id: string): Promise<CourseDocument> {
    const course = await this.courseModel.findById(id).exec();
    if (!course) throw new NotFoundException('This course does not exist.');
    course.isPublished = !course.isPublished;
    await course.save();
    return (await this.findPopulated(id).exec()) as CourseDocument;
  }

  async reorder(items: ReorderItemDto[]): Promise<void> {
    await this.courseModel.bulkWrite(
      items.map(({ id, order }) => ({
        updateOne: { filter: { _id: oid(id) } as any, update: { $set: { order } } },
      })) as any,
    );
  }

  async uploadThumbnail(courseId: string, file: Express.Multer.File): Promise<CourseDocument> {
    const course = await this.courseModel.findById(courseId).exec();
    if (!course) throw new NotFoundException('This course does not exist.');

    const uploadResult = await new Promise<any>((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        { resource_type: 'image', folder: `ai-bbi/courses/${courseId}` },
        (error, result) => (error ? reject(error) : resolve(result)),
      );
      uploadStream.end(file.buffer);
    });

    await this.courseModel.findByIdAndUpdate(courseId, { $set: { thumbnail: uploadResult.secure_url } }).exec();
    return (await this.findPopulated(courseId).exec()) as CourseDocument;
  }
}
'@

Write-ProjectFile "src/courses/student-courses.controller.ts" @'
import { Controller, Get, HttpCode, HttpStatus, Param, Query, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { CoursesService } from './courses.service';

@UseGuards(AuthGuard)
@Controller('courses')
export class StudentCoursesController {
  constructor(private readonly coursesService: CoursesService) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  findPublished(@Query('levelId') levelId?: string) {
    return this.coursesService.findPublished(levelId);
  }

  @Get(':courseId')
  @HttpCode(HttpStatus.OK)
  findOne(@Req() req: any, @Param('courseId') courseId: string) {
    return this.coursesService.findForLearner(courseId, req.user.sub, req.user.role);
  }
}
'@

# ---------------------------------------------------------------- Lessons
Write-ProjectFile "src/lessons/lessons.module.ts" @'
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Assessment, AssessmentSchema } from '../assessments/assessment.schema';
import { QuizAttempt, QuizAttemptSchema } from '../assessments/quiz-attempt.schema';
import { Enrollment, EnrollmentSchema } from '../enrollments/enrollment.schema';
import { PlacementQuestion, PlacementQuestionSchema } from '../placement-questions/placement-question.schema';
import { Lesson, LessonSchema } from './lesson.schema';
import { LessonsController } from './lessons.controller';
import { LessonsService } from './lessons.service';
import { StudentLessonDetailsController, StudentLessonsController } from './student-lessons.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Lesson.name, schema: LessonSchema },
      { name: Assessment.name, schema: AssessmentSchema },
      { name: PlacementQuestion.name, schema: PlacementQuestionSchema },
      { name: QuizAttempt.name, schema: QuizAttemptSchema },
      { name: Enrollment.name, schema: EnrollmentSchema },
    ]),
  ],
  providers: [LessonsService],
  controllers: [LessonsController, StudentLessonsController, StudentLessonDetailsController],
  exports: [LessonsService],
})
export class LessonsModule {}
'@

Write-ProjectFile "src/lessons/lessons.service.ts" @'
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { v2 as cloudinary } from 'cloudinary';
import { Model, Types } from 'mongoose';
import { Assessment } from '../assessments/assessment.schema';
import { QuizAttempt } from '../assessments/quiz-attempt.schema';
import { Enrollment } from '../enrollments/enrollment.schema';
import { PlacementQuestion } from '../placement-questions/placement-question.schema';
import { Lesson, LessonDocument } from './lesson.schema';
import { CreateLessonDto, ReorderItemDto, UpdateLessonDto } from './lessons.dto';

const oid = (id: string) => new Types.ObjectId(id);
const STAFF_ROLES = ['ADMIN', 'INSTRUCTOR'];
const CONTENT_FIELDS = ['videoUrl', 'textContent', 'fileUrl'];

@Injectable()
export class LessonsService {
  constructor(
    @InjectModel(Lesson.name) private readonly lessonModel: Model<LessonDocument>,
    @InjectModel(Assessment.name) private readonly assessmentModel: Model<any>,
    @InjectModel(PlacementQuestion.name) private readonly questionModel: Model<any>,
    @InjectModel(QuizAttempt.name) private readonly attemptModel: Model<any>,
    @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<any>,
    private readonly configService: ConfigService,
  ) {
    cloudinary.config({
      cloud_name: this.configService.get<string>('cloudinary.cloudName'),
      api_key: this.configService.get<string>('cloudinary.apiKey'),
      api_secret: this.configService.get<string>('cloudinary.apiSecret'),
    });
  }

  // ---------------------------------------------------------------- Admin

  async findBySection(sectionId: string): Promise<LessonDocument[]> {
    return this.lessonModel.find({ sectionId: oid(sectionId) }).sort({ order: 1 }).exec();
  }

  async findOne(id: string): Promise<LessonDocument> {
    const lesson = await this.lessonModel.findById(id).exec();
    if (!lesson) throw new NotFoundException('This lesson does not exist.');
    return lesson;
  }

  async create(sectionId: string, courseId: string, dto: CreateLessonDto): Promise<LessonDocument> {
    return this.lessonModel.create({
      ...dto,
      sectionId: oid(sectionId),
      courseId: oid(courseId),
    });
  }

  async update(id: string, dto: UpdateLessonDto): Promise<LessonDocument> {
    if (dto.isPublished === true) {
      const existing = await this.lessonModel.findById(id).exec();
      if (!existing) throw new NotFoundException('This lesson does not exist.');
      const hasContent = [
        dto.videoUrl ?? existing.videoUrl,
        dto.textContent ?? existing.textContent,
        dto.fileUrl ?? existing.fileUrl,
      ].some((value) => typeof value === 'string' && value.trim() !== '');
      if (!hasContent) {
        throw new BadRequestException('Add content to the lesson before publishing it.');
      }
    }
    const lesson = await this.lessonModel.findByIdAndUpdate(id, { $set: dto }, { new: true, runValidators: true }).exec();
    if (!lesson) throw new NotFoundException('This lesson does not exist.');
    return lesson;
  }

  /** Deletes the lesson with its quiz, the quiz's questions and everyone's attempts. */
  async remove(id: string): Promise<void> {
    const lesson = await this.lessonModel.findById(id).exec();
    if (!lesson) throw new NotFoundException('This lesson does not exist.');

    const assessments = await this.assessmentModel.find({ lessonId: lesson._id }).select('_id').lean().exec();
    const assessmentIds = assessments.map((assessment: { _id: Types.ObjectId }) => assessment._id);
    if (assessmentIds.length) {
      await this.questionModel.deleteMany({ assessmentId: { $in: assessmentIds } }).exec();
      await this.attemptModel.deleteMany({ assessmentId: { $in: assessmentIds } }).exec();
      await this.assessmentModel.deleteMany({ _id: { $in: assessmentIds } }).exec();
    }
    await this.lessonModel.findByIdAndDelete(id).exec();
  }

  async reorder(sectionId: string, items: ReorderItemDto[]): Promise<void> {
    await this.lessonModel.bulkWrite(
      items.map(({ id, order }) => ({
        updateOne: { filter: { _id: oid(id), sectionId: oid(sectionId) } as any, update: { $set: { order } } },
      })) as any,
    );
  }

  async uploadFile(lessonId: string, file: Express.Multer.File, fileType: 'video' | 'file'): Promise<LessonDocument> {
    const lesson = await this.lessonModel.findById(lessonId).exec();
    if (!lesson) throw new NotFoundException('This lesson does not exist.');

    const uploadResult = await new Promise<any>((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        { resource_type: fileType === 'video' ? 'video' : 'raw', folder: `ai-bbi/lessons/${lessonId}` },
        (error, result) => (error ? reject(error) : resolve(result)),
      );
      uploadStream.end(file.buffer);
    });

    const updateData =
      fileType === 'video'
        ? { videoUrl: uploadResult.secure_url, videoDuration: Math.round(uploadResult.duration ?? 0) }
        : { fileUrl: uploadResult.secure_url };

    const updated = await this.lessonModel.findByIdAndUpdate(lessonId, { $set: updateData }, { new: true }).exec();
    return updated!;
  }

  // ---------------------------------------------------------------- Learners

  /**
   * Published lessons of a section. Content (video, text, file) is only included for
   * enrolled learners, free preview lessons, and staff.
   */
  async findPublishedForLearner(sectionId: string, userId: string, role?: string) {
    const lessons = await this.lessonModel.find({ sectionId: oid(sectionId), isPublished: true }).sort({ order: 1 }).lean().exec();
    if (lessons.length === 0) return [];

    const canSeeAll = await this.canSeeContent(userId, role, lessons[0].courseId.toString());
    return lessons.map((lesson) => (canSeeAll || lesson.isFree ? lesson : this.hideContent(lesson)));
  }

  async findOneForLearner(lessonId: string, userId: string, role?: string) {
    const lesson = await this.lessonModel.findById(lessonId).lean().exec();
    const staff = Boolean(role && STAFF_ROLES.includes(role));
    if (!lesson || (!lesson.isPublished && !staff)) {
      throw new NotFoundException('This lesson is not available.');
    }
    if (staff || lesson.isFree || (await this.isEnrolled(userId, lesson.courseId.toString()))) {
      return lesson;
    }
    return this.hideContent(lesson);
  }

  private async canSeeContent(userId: string, role: string | undefined, courseId: string): Promise<boolean> {
    if (role && STAFF_ROLES.includes(role)) return true;
    return this.isEnrolled(userId, courseId);
  }

  private async isEnrolled(userId: string, courseId: string): Promise<boolean> {
    return Boolean(await this.enrollmentModel.exists({ userId: oid(userId), courseId: oid(courseId) }));
  }

  private hideContent<T extends object>(lesson: T): T & { contentLocked: true } {
    const copy = { ...lesson } as Record<string, unknown>;
    for (const field of CONTENT_FIELDS) delete copy[field];
    return { ...(copy as T), contentLocked: true };
  }
}
'@

Write-ProjectFile "src/lessons/student-lessons.controller.ts" @'
import { Controller, Get, HttpCode, HttpStatus, Param, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { LessonsService } from './lessons.service';

@UseGuards(AuthGuard)
@Controller('sections')
export class StudentLessonsController {
  constructor(private readonly lessonsService: LessonsService) {}

  @Get(':sectionId/lessons')
  @HttpCode(HttpStatus.OK)
  findBySection(@Req() req: any, @Param('sectionId') sectionId: string) {
    return this.lessonsService.findPublishedForLearner(sectionId, req.user.sub, req.user.role);
  }
}

@UseGuards(AuthGuard)
@Controller('lessons')
export class StudentLessonDetailsController {
  constructor(private readonly lessonsService: LessonsService) {}

  @Get(':lessonId')
  @HttpCode(HttpStatus.OK)
  findOne(@Req() req: any, @Param('lessonId') lessonId: string) {
    return this.lessonsService.findOneForLearner(lessonId, req.user.sub, req.user.role);
  }
}
'@

# ---------------------------------------------------------------- Sections
Write-ProjectFile "src/sections/sections.module.ts" @'
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Assessment, AssessmentSchema } from '../assessments/assessment.schema';
import { QuizAttempt, QuizAttemptSchema } from '../assessments/quiz-attempt.schema';
import { Lesson, LessonSchema } from '../lessons/lesson.schema';
import { PlacementQuestion, PlacementQuestionSchema } from '../placement-questions/placement-question.schema';
import { Section, SectionSchema } from './section.schema';
import { SectionsController } from './sections.controller';
import { SectionsService } from './sections.service';
import { StudentSectionsController } from './student-sections.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Section.name, schema: SectionSchema },
      { name: Lesson.name, schema: LessonSchema },
      { name: Assessment.name, schema: AssessmentSchema },
      { name: PlacementQuestion.name, schema: PlacementQuestionSchema },
      { name: QuizAttempt.name, schema: QuizAttemptSchema },
    ]),
  ],
  providers: [SectionsService],
  controllers: [SectionsController, StudentSectionsController],
  exports: [SectionsService],
})
export class SectionsModule {}
'@

Write-ProjectFile "src/sections/sections.service.ts" @'
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Assessment } from '../assessments/assessment.schema';
import { QuizAttempt } from '../assessments/quiz-attempt.schema';
import { Lesson } from '../lessons/lesson.schema';
import { PlacementQuestion } from '../placement-questions/placement-question.schema';
import { Section, SectionDocument } from './section.schema';
import { CreateSectionDto, ReorderItemDto, UpdateSectionDto } from './sections.dto';

const oid = (id: string) => new Types.ObjectId(id);

@Injectable()
export class SectionsService {
  constructor(
    @InjectModel(Section.name) private readonly sectionModel: Model<SectionDocument>,
    @InjectModel(Lesson.name) private readonly lessonModel: Model<any>,
    @InjectModel(Assessment.name) private readonly assessmentModel: Model<any>,
    @InjectModel(PlacementQuestion.name) private readonly questionModel: Model<any>,
    @InjectModel(QuizAttempt.name) private readonly attemptModel: Model<any>,
  ) {}

  async findByCourse(courseId: string): Promise<SectionDocument[]> {
    return this.sectionModel.find({ courseId: oid(courseId) }).sort({ order: 1 }).exec();
  }

  async create(courseId: string, dto: CreateSectionDto): Promise<SectionDocument> {
    return this.sectionModel.create({ ...dto, courseId: oid(courseId) });
  }

  async update(id: string, dto: UpdateSectionDto): Promise<SectionDocument> {
    const section = await this.sectionModel.findByIdAndUpdate(id, { $set: dto }, { new: true, runValidators: true }).exec();
    if (!section) throw new NotFoundException('This section does not exist.');
    return section;
  }

  /** Deletes the section with its lessons, their quizzes, quiz questions and attempts. */
  async remove(id: string): Promise<void> {
    const section = await this.sectionModel.findById(id).exec();
    if (!section) throw new NotFoundException('This section does not exist.');

    const lessons = await this.lessonModel.find({ sectionId: section._id }).select('_id').lean().exec();
    const lessonIds = lessons.map((lesson: { _id: Types.ObjectId }) => lesson._id);

    if (lessonIds.length) {
      const assessments = await this.assessmentModel.find({ lessonId: { $in: lessonIds } }).select('_id').lean().exec();
      const assessmentIds = assessments.map((assessment: { _id: Types.ObjectId }) => assessment._id);
      if (assessmentIds.length) {
        await this.questionModel.deleteMany({ assessmentId: { $in: assessmentIds } }).exec();
        await this.attemptModel.deleteMany({ assessmentId: { $in: assessmentIds } }).exec();
        await this.assessmentModel.deleteMany({ _id: { $in: assessmentIds } }).exec();
      }
      await this.lessonModel.deleteMany({ _id: { $in: lessonIds } }).exec();
    }
    await this.sectionModel.findByIdAndDelete(id).exec();
  }

  async reorder(courseId: string, items: ReorderItemDto[]): Promise<void> {
    await this.sectionModel.bulkWrite(
      items.map(({ id, order }) => ({
        updateOne: { filter: { _id: oid(id), courseId: oid(courseId) } as any, update: { $set: { order } } },
      })) as any,
    );
  }
}
'@

# ---------------------------------------------------------------- Assessments
Write-ProjectFile "src/assessments/assessments.module.ts" @'
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Enrollment, EnrollmentSchema } from '../enrollments/enrollment.schema';
import { Lesson, LessonSchema } from '../lessons/lesson.schema';
import { PlacementQuestion, PlacementQuestionSchema } from '../placement-questions/placement-question.schema';
import { Assessment, AssessmentSchema } from './assessment.schema';
import { AssessmentsController } from './assessments.controller';
import { AssessmentsService } from './assessments.service';
import { QuizAttempt, QuizAttemptSchema } from './quiz-attempt.schema';
import { StudentQuizzesController } from './student-quizzes.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Assessment.name, schema: AssessmentSchema },
      { name: Lesson.name, schema: LessonSchema },
      { name: PlacementQuestion.name, schema: PlacementQuestionSchema },
      { name: QuizAttempt.name, schema: QuizAttemptSchema },
      { name: Enrollment.name, schema: EnrollmentSchema },
    ]),
  ],
  providers: [AssessmentsService],
  controllers: [AssessmentsController, StudentQuizzesController],
  exports: [AssessmentsService, MongooseModule],
})
export class AssessmentsModule {}
'@

Write-ProjectFile "src/assessments/assessments.service.ts" @'
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Enrollment } from '../enrollments/enrollment.schema';
import { Lesson } from '../lessons/lesson.schema';
import { PlacementQuestion, PlacementQuestionDocument, QuestionType } from '../placement-questions/placement-question.schema';
import { Assessment, AssessmentDocument } from './assessment.schema';
import { CreateAssessmentDto, CreateQuizQuestionDto, UpdateAssessmentDto } from './assessments.dto';
import { QuizAttempt, QuizAttemptDocument } from './quiz-attempt.schema';

const oid = (id: string) => new Types.ObjectId(id);
const STAFF_ROLES = ['ADMIN', 'INSTRUCTOR'];

@Injectable()
export class AssessmentsService {
  constructor(
    @InjectModel(Assessment.name) private readonly assessmentModel: Model<AssessmentDocument>,
    @InjectModel(Lesson.name) private readonly lessonModel: Model<any>,
    @InjectModel(PlacementQuestion.name) private readonly questionModel: Model<PlacementQuestionDocument>,
    @InjectModel(QuizAttempt.name) private readonly attemptModel: Model<QuizAttemptDocument>,
    @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<any>,
  ) {}

  // ---------------------------------------------------------------- Admin

  async create(lessonId: string, courseId: string, dto: CreateAssessmentDto): Promise<AssessmentDocument> {
    const existing = await this.assessmentModel.exists({ lessonId: oid(lessonId) as any });
    if (existing) throw new BadRequestException('This lesson already has a quiz.');

    const assessment = await this.assessmentModel.create({
      ...dto,
      lessonId: oid(lessonId) as any,
      courseId: oid(courseId) as any,
    });
    await this.lessonModel.findByIdAndUpdate(lessonId, { $set: { assessmentId: assessment._id } }).exec();
    return assessment;
  }

  async findByLesson(lessonId: string): Promise<AssessmentDocument | null> {
    return this.assessmentModel.findOne({ lessonId: oid(lessonId) as any }).populate('questions').exec();
  }

  async findOne(id: string): Promise<AssessmentDocument> {
    const assessment = await this.assessmentModel.findById(id).populate('questions').exec();
    if (!assessment) throw new NotFoundException('This quiz does not exist.');
    return assessment;
  }

  async update(id: string, dto: UpdateAssessmentDto): Promise<AssessmentDocument> {
    const existing = await this.assessmentModel.findById(id).exec();
    if (!existing) throw new NotFoundException('This quiz does not exist.');

    const willBeRequired = dto.isRequired ?? existing.isRequired;
    if (willBeRequired && existing.questions.length === 0) {
      throw new BadRequestException('Add at least one question before making the quiz required.');
    }

    const updated = await this.assessmentModel
      .findByIdAndUpdate(id, { $set: dto }, { new: true, runValidators: true })
      .populate('questions')
      .exec();
    return updated!;
  }

  /** Deletes the quiz, the questions written for it and everyone's attempts. */
  async remove(id: string): Promise<void> {
    const assessment = await this.assessmentModel.findById(id).exec();
    if (!assessment) throw new NotFoundException('This quiz does not exist.');

    await this.questionModel.deleteMany({ assessmentId: assessment._id } as any).exec();
    await this.attemptModel.deleteMany({ assessmentId: assessment._id } as any).exec();
    await this.lessonModel.findByIdAndUpdate(assessment.lessonId, { $unset: { assessmentId: '' } }).exec();
    await this.assessmentModel.findByIdAndDelete(id).exec();
  }

  async addQuestions(id: string, questionIds: string[]): Promise<AssessmentDocument> {
    const assessment = await this.assessmentModel.findById(id).exec();
    if (!assessment) throw new NotFoundException('This quiz does not exist.');

    const updated = await this.assessmentModel
      .findByIdAndUpdate(id, { $addToSet: { questions: { $each: questionIds.map(oid) as any } } }, { new: true })
      .populate('questions')
      .exec();
    return updated!;
  }

  async createQuestion(assessmentId: string, dto: CreateQuizQuestionDto): Promise<AssessmentDocument> {
    const assessment = await this.assessmentModel.findById(assessmentId).exec();
    if (!assessment) throw new NotFoundException('This quiz does not exist.');

    const normalizedAnswer = (dto.correctAnswer ?? '').trim();
    let options: { id: string; text: string; isCorrect: boolean }[] = [];

    if (dto.questionType === 'multiple_choice' && dto.options) {
      options = dto.options.map((option) => ({
        id: option.id,
        text: option.text,
        isCorrect: option.id.toLowerCase() === normalizedAnswer.toLowerCase(),
      }));
    } else if (dto.questionType === 'true_false') {
      options = [
        { id: 'true', text: 'True', isCorrect: normalizedAnswer.toLowerCase() === 'true' },
        { id: 'false', text: 'False', isCorrect: normalizedAnswer.toLowerCase() === 'false' },
      ];
    }

    const questionType =
      dto.questionType === 'true_false'
        ? QuestionType.TRUE_FALSE
        : dto.questionType === 'fill_in_the_gap'
          ? QuestionType.FILL_IN_THE_GAP
          : QuestionType.MULTIPLE_CHOICE;

    const question = await this.questionModel.create({
      questionText: dto.questionText.trim(),
      questionType,
      options,
      correctAnswer: normalizedAnswer,
      explanation: dto.explanation?.trim() || undefined,
      assessmentId: oid(assessmentId) as any,
      isActive: true,
    });

    const updated = await this.assessmentModel
      .findByIdAndUpdate(assessmentId, { $push: { questions: question._id } }, { new: true })
      .populate('questions')
      .exec();
    return updated!;
  }

  async removeQuestion(assessmentId: string, questionId: string): Promise<AssessmentDocument> {
    const assessment = await this.assessmentModel.findById(assessmentId).exec();
    if (!assessment) throw new NotFoundException('This quiz does not exist.');

    if (assessment.isRequired && assessment.questions.length <= 1) {
      throw new BadRequestException("A required quiz needs at least one question. Make the quiz optional first, or add another question.");
    }

    await this.questionModel.deleteOne({ _id: oid(questionId), assessmentId: assessment._id } as any).exec();
    const updated = await this.assessmentModel
      .findByIdAndUpdate(assessmentId, { $pull: { questions: oid(questionId) as any } }, { new: true })
      .populate('questions')
      .exec();
    return updated!;
  }

  // ---------------------------------------------------------------- Learners

  /** Only enrolled learners and staff can open or submit a course's quizzes. */
  private async assertCanTake(assessment: AssessmentDocument, userId: string, role?: string): Promise<void> {
    if (role && STAFF_ROLES.includes(role)) return;
    const enrolled = await this.enrollmentModel.exists({ userId: oid(userId), courseId: assessment.courseId });
    if (!enrolled) throw new ForbiddenException('Enroll in this course to take its quizzes.');
  }

  async getStudentQuiz(assessmentId: string, userId: string, role?: string) {
    const assessment = await this.assessmentModel.findById(assessmentId).populate('questions').exec();
    if (!assessment) throw new NotFoundException('This quiz does not exist.');
    await this.assertCanTake(assessment, userId, role);

    // Never send correct answers or explanations before submission
    const questions = (assessment.questions as any[]).map((question) => ({
      _id: question._id.toString(),
      questionText: question.questionText,
      questionType: question.questionType,
      options: (question.options || []).map((option: any) => ({ id: option.id, text: option.text })),
    }));

    return {
      _id: assessment._id.toString(),
      lessonId: assessment.lessonId?.toString(),
      courseId: assessment.courseId?.toString(),
      title: assessment.title,
      instructions: assessment.instructions,
      passMark: assessment.passMark,
      isRequired: assessment.isRequired,
      questions,
    };
  }

  async submitQuiz(assessmentId: string, userId: string, submittedAnswers: { questionId: string; answer: string }[], role?: string) {
    const assessment = await this.assessmentModel.findById(assessmentId).populate('questions').exec();
    if (!assessment) throw new NotFoundException('This quiz does not exist.');
    await this.assertCanTake(assessment, userId, role);

    const questions = (assessment.questions as any[]) || [];
    const answerMap = new Map<string, string>();
    for (const item of submittedAnswers || []) {
      if (item?.questionId) answerMap.set(item.questionId.toString(), item.answer ?? '');
    }

    let score = 0;
    const evaluatedAnswers: { questionId: string; correct: boolean; yourAnswer: string; correctAnswer: string; explanation?: string }[] = [];

    for (const question of questions) {
      const questionId = question._id.toString();
      const yourAnswer = (answerMap.get(questionId) ?? '').trim();
      const expectedAnswer = (question.correctAnswer ?? '').trim();
      let isCorrect = false;

      if (question.questionType === QuestionType.FILL_IN_THE_GAP) {
        isCorrect = yourAnswer.length > 0 && yourAnswer.toLowerCase() === expectedAnswer.toLowerCase();
      } else {
        const correctOption = (question.options || []).find((option: any) => option.isCorrect);
        const correctId = correctOption?.id ?? expectedAnswer;
        isCorrect = yourAnswer.length > 0 && yourAnswer.toLowerCase() === correctId.toLowerCase();
      }
      if (isCorrect) score++;

      let displayCorrectAnswer = expectedAnswer;
      if (question.questionType === QuestionType.MULTIPLE_CHOICE && question.options) {
        const correctOption = question.options.find(
          (option: any) => option.isCorrect || option.id.toLowerCase() === expectedAnswer.toLowerCase(),
        );
        if (correctOption) displayCorrectAnswer = `${correctOption.id.toUpperCase()}: ${correctOption.text}`;
      } else if (question.questionType === QuestionType.TRUE_FALSE) {
        displayCorrectAnswer = expectedAnswer.toLowerCase() === 'true' ? 'True' : 'False';
      }

      evaluatedAnswers.push({
        questionId,
        correct: isCorrect,
        yourAnswer,
        correctAnswer: displayCorrectAnswer,
        explanation: question.explanation,
      });
    }

    const total = questions.length;
    const percentage = total > 0 ? Math.round((score / total) * 100) : 100;
    const passed = percentage >= assessment.passMark;

    const attempt = await this.attemptModel.create({
      userId: oid(userId),
      assessmentId: assessment._id,
      courseId: assessment.courseId as any,
      lessonId: assessment.lessonId as any,
      score,
      total,
      percentage,
      passed,
      answers: evaluatedAnswers,
      submittedAt: new Date(),
    } as any);

    return {
      attemptId: (attempt as any)._id.toString(),
      score,
      total,
      percentage,
      passed,
      passMark: assessment.passMark,
      answers: evaluatedAnswers,
    };
  }

  async getStudentAttempts(assessmentId: string, userId: string) {
    const attempts = await this.attemptModel
      .find({ assessmentId: oid(assessmentId) as any, userId: oid(userId) as any })
      .sort({ createdAt: -1 })
      .exec();

    return attempts.map((attempt) => ({
      _id: attempt._id.toString(),
      assessmentId: attempt.assessmentId.toString(),
      userId: attempt.userId.toString(),
      score: attempt.score,
      total: attempt.total,
      percentage: attempt.percentage,
      passed: attempt.passed,
      submittedAt: attempt.submittedAt?.toISOString() ?? (attempt as any).createdAt?.toISOString(),
    }));
  }
}
'@

Write-ProjectFile "src/assessments/student-quizzes.controller.ts" @'
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { SubmitQuizDto } from './assessments.dto';
import { AssessmentsService } from './assessments.service';

@UseGuards(AuthGuard)
@Controller('student/quizzes')
export class StudentQuizzesController {
  constructor(private readonly assessmentsService: AssessmentsService) {}

  @Get(':assessmentId')
  @HttpCode(HttpStatus.OK)
  getQuiz(@Param('assessmentId') assessmentId: string, @Req() req: any) {
    return this.assessmentsService.getStudentQuiz(assessmentId, req.user.sub, req.user.role);
  }

  @Post(':assessmentId/submit')
  @HttpCode(HttpStatus.OK)
  submitQuiz(@Param('assessmentId') assessmentId: string, @Req() req: any, @Body() body: SubmitQuizDto) {
    return this.assessmentsService.submitQuiz(assessmentId, req.user.sub, body.answers, req.user.role);
  }

  @Get(':assessmentId/attempts')
  @HttpCode(HttpStatus.OK)
  getAttempts(@Param('assessmentId') assessmentId: string, @Req() req: any) {
    return this.assessmentsService.getStudentAttempts(assessmentId, req.user.sub);
  }
}
'@

# ---------------------------------------------------------------- Placement / skill check
Write-ProjectFile "src/placement-questions/placement-questions.service.ts" @'
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import OpenAI from 'openai';
import { z } from 'zod';
import { LearnerLevelsService } from '../learner-levels/learner-levels.service';
import { MasterySource } from '../skill-mastery/learner-skill-mastery.schema';
import { SkillMasteryService } from '../skill-mastery/skill-mastery.service';
import { SkillsService } from '../skills/skills.service';
import { UsersService } from '../users/users.service';
import { EvaluateTestDto } from './learner-test.dto';
import { PlacementQuestion, PlacementQuestionDocument, QuestionType } from './placement-question.schema';
import { CreatePlacementQuestionDto, GenerateQuestionsDto, UpdatePlacementQuestionDto } from './placement-questions.dto';
import { SkillPlacementResult, SkillPlacementVerdict, SubmitSkillPlacementDto } from './skill-placement.dto';

// Validates what OpenAI returns
const QuestionOptionZod = z.object({
  id: z.string(),
  text: z.string(),
  isCorrect: z.boolean().optional().default(false),
});

const PlacementQuestionZod = z.object({
  questionText: z.string().min(5),
  questionType: z.enum(['multiple_choice', 'fill_in_the_gap']),
  options: z.array(QuestionOptionZod).optional().default([]),
  correctAnswer: z.string().optional(),
  gradingStrategy: z.enum(['exact', 'fuzzy', 'ai']).optional().default('exact'),
  explanation: z.string().optional(),
  difficultyEstimate: z.number().min(1).max(5).optional().default(3),
});

const GeneratedQuestionsZod = z.array(PlacementQuestionZod);

const oid = (id: string) => new Types.ObjectId(id);

/**
 * Placement questions belong to either a level or a skill. Both are stored in the
 * levelId field; the id itself tells them apart (a level and a skill never share one).
 */
@Injectable()
export class PlacementQuestionsService {
  private readonly logger = new Logger(PlacementQuestionsService.name);
  private readonly openai: OpenAI;

  private readonly SKILL_QUIZ_SIZE = 5;
  private readonly PASSING_THRESHOLD = 70;

  constructor(
    @InjectModel(PlacementQuestion.name) private readonly questionModel: Model<PlacementQuestionDocument>,
    private readonly levelsService: LearnerLevelsService,
    private readonly configService: ConfigService,
    private readonly usersService: UsersService,
    private readonly skillMasteryService: SkillMasteryService,
    private readonly skillsService: SkillsService,
  ) {
    this.openai = new OpenAI({ apiKey: this.configService.get<string>('openai.apiKey') });
  }

  // ---------------------------------------------------------------- Admin

  async findByLevel(levelId: string): Promise<PlacementQuestionDocument[]> {
    return this.questionModel.find({ levelId: oid(levelId) } as any).sort({ createdAt: -1 }).exec();
  }

  async findOne(id: string): Promise<PlacementQuestionDocument> {
    const question = await this.questionModel.findById(id).exec();
    if (!question) throw new NotFoundException('This question does not exist.');
    return question;
  }

  async create(dto: CreatePlacementQuestionDto): Promise<PlacementQuestionDocument> {
    return this.questionModel.create({ ...dto, levelId: oid(dto.levelId) } as any);
  }

  async update(id: string, dto: UpdatePlacementQuestionDto): Promise<PlacementQuestionDocument> {
    const question = await this.questionModel.findByIdAndUpdate(id, { $set: dto }, { new: true, runValidators: true }).exec();
    if (!question) throw new NotFoundException('This question does not exist.');
    return question;
  }

  async remove(id: string): Promise<void> {
    const result = await this.questionModel.findByIdAndDelete(id).exec();
    if (!result) throw new NotFoundException('This question does not exist.');
  }

  activate(id: string) {
    return this.update(id, { isActive: true });
  }

  deactivate(id: string) {
    return this.update(id, { isActive: false });
  }

  async generate(dto: GenerateQuestionsDto): Promise<PlacementQuestionDocument[]> {
    const { levelId, count, questionTypes } = dto;
    const appName = this.configService.get<string>('appName') ?? 'AI-BBI';

    const typesDescription = questionTypes
      .map((type) =>
        type === QuestionType.MULTIPLE_CHOICE
          ? 'multiple_choice (with 4 options, exactly one isCorrect: true)'
          : 'fill_in_the_gap (with correctAnswer string and gradingStrategy)',
      )
      .join(' and ');

    let contextLine = '';
    let subjectLabel = 'this topic';
    try {
      const skill = await this.skillsService.findOne(levelId);
      contextLine = `Skill: "${skill.name}"\nCategory: "${skill.category}"${skill.description ? `\nDescription: "${skill.description}"` : ''}`;
      subjectLabel = `the skill "${skill.name}"`;
    } catch {
      try {
        const level = await this.levelsService.findOne(levelId);
        contextLine = `Level: "${level.name}"\nLevel description: "${level.description}"`;
        subjectLabel = `the level "${level.name}"`;
      } catch {
        contextLine = `Topic id: "${levelId}"`;
      }
    }

    const prompt = `You are an expert AI and machine learning curriculum designer for ${appName}, an online AI learning institute.

${contextLine}

Task: Generate exactly ${count} placement question(s) that check whether a learner already knows ${subjectLabel}. Test existing knowledge; do not teach new content.

Question type(s): ${typesDescription}

Return ONLY a JSON object of the form {"questions": [...]} with exactly ${count} items. Each item:
- questionText: string
- questionType: "multiple_choice" | "fill_in_the_gap"
- options: array of { id: string, text: string, isCorrect: boolean } - ONLY for multiple_choice, ids "a", "b", "c", "d", exactly one isCorrect: true
- correctAnswer: string - ONLY for fill_in_the_gap
- gradingStrategy: "exact" | "fuzzy" | "ai" - ONLY for fill_in_the_gap
- explanation: string (short, shown after answering)
- difficultyEstimate: number from 1 to 5

If several types are requested, mix them in roughly equal numbers.`;

    let rawJson: string;
    try {
      const completion = await this.openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.7,
        response_format: { type: 'json_object' },
      });
      const raw = completion.choices[0]?.message?.content ?? '[]';
      const parsed = JSON.parse(raw);
      rawJson = Array.isArray(parsed) ? raw : JSON.stringify(parsed.questions ?? parsed[Object.keys(parsed)[0]] ?? []);
    } catch (error) {
      this.logger.error('OpenAI request failed', (error as Error)?.stack);
      throw new BadRequestException("Questions couldn't be generated right now. Try again in a minute.");
    }

    let validated: z.infer<typeof GeneratedQuestionsZod>;
    try {
      validated = GeneratedQuestionsZod.parse(JSON.parse(rawJson));
    } catch (error) {
      this.logger.error('Generated questions failed validation', (error as Error)?.stack);
      throw new BadRequestException('The generated questions were not in the right format. Try again.');
    }

    const saved = await this.questionModel.insertMany(
      validated.map((question) => ({ ...question, levelId: oid(levelId), isActive: false })),
    );
    return saved as unknown as PlacementQuestionDocument[];
  }

  // ---------------------------------------------------------------- Shared grading

  private isCorrect(question: PlacementQuestionDocument, answer: string): boolean {
    const given = (answer ?? '').trim().toLowerCase();
    if (!given) return false;
    if (question.questionType === QuestionType.FILL_IN_THE_GAP) {
      return Boolean(question.correctAnswer) && question.correctAnswer!.trim().toLowerCase() === given;
    }
    const correct = question.options.find((option) => option.isCorrect);
    return Boolean(correct) && correct!.id.toLowerCase() === given;
  }

  /** First answer per question id only, so a question can't be counted twice. */
  private dedupe(answers: { questionId: string; answer: string }[]): Map<string, string> {
    const map = new Map<string, string>();
    for (const item of answers) {
      if (item?.questionId && Types.ObjectId.isValid(item.questionId) && !map.has(item.questionId)) {
        map.set(item.questionId, item.answer ?? '');
      }
    }
    return map;
  }

  // ---------------------------------------------------------------- Level placement test (older flow)

  async getLearnerTest(levelId: string) {
    const questions = await this.questionModel
      .aggregate([{ $match: { levelId: oid(levelId), isActive: true } }, { $sample: { size: 5 } }])
      .exec();
    return questions.map((question) => ({
      _id: question._id,
      levelId: question.levelId,
      questionText: question.questionText,
      questionType: question.questionType,
      options: (question.options ?? []).map((option: any) => ({ id: option.id, text: option.text })),
      difficultyEstimate: question.difficultyEstimate,
    }));
  }

  async evaluateLearnerTest(userId: string, dto: EvaluateTestDto) {
    const answers = this.dedupe(dto.answers);
    const questions = await this.questionModel
      .find({ _id: { $in: [...answers.keys()].map(oid) }, levelId: oid(dto.levelId), isActive: true } as any)
      .exec();

    const score = questions.filter((question) => this.isCorrect(question, answers.get(question._id.toString()) ?? '')).length;
    const total = questions.length;
    const percentage = total > 0 ? (score / total) * 100 : 0;
    let assignedLevelId = dto.levelId;

    if (percentage < 60) {
      const allLevels = await this.levelsService.findAll();
      const index = allLevels.findIndex((level) => level._id.toString() === dto.levelId);
      if (index > 0) assignedLevelId = allLevels[index - 1]._id.toString();
    }

    await this.usersService.updateUserLevel(userId, assignedLevelId);
    return { score, total, percentage, passed: percentage >= 60, assignedLevelId };
  }

  // ---------------------------------------------------------------- Skill check (onboarding)

  /** Up to 5 random active questions per skill, with answers removed. */
  async getSkillQuiz(skillIds: string[]) {
    return Promise.all(
      skillIds.map(async (skillId) => {
        const questions = await this.questionModel
          .aggregate([{ $match: { levelId: oid(skillId), isActive: true } }, { $sample: { size: this.SKILL_QUIZ_SIZE } }])
          .exec();
        return {
          skillId,
          questions: questions.map((question) => ({
            _id: question._id,
            questionText: question.questionText,
            questionType: question.questionType,
            options: (question.options ?? []).map((option: any) => ({ id: option.id, text: option.text })),
            difficultyEstimate: question.difficultyEstimate,
          })),
        };
      }),
    );
  }

  /**
   * Grades the skill check and grants mastery for skills that pass.
   * Every answer must be to an active question of that same skill, each question
   * counts once, and the learner must answer as many questions as the check asked.
   */
  async evaluateSkillPlacement(learnerId: string, dto: SubmitSkillPlacementDto): Promise<SkillPlacementResult> {
    const verdicts: SkillPlacementVerdict[] = [];
    const masteredSkillIds: string[] = [];
    const failedSkillIds: string[] = [];
    const seenSkills = new Set<string>();

    for (const { skillId, answers } of dto.results) {
      if (seenSkills.has(skillId)) continue;
      seenSkills.add(skillId);

      const skillObjectId = oid(skillId);
      const answerMap = this.dedupe(answers);
      const questions = await this.questionModel
        .find({ _id: { $in: [...answerMap.keys()].map(oid) }, levelId: skillObjectId, isActive: true } as any)
        .exec();

      const available = await this.questionModel.countDocuments({ levelId: skillObjectId, isActive: true } as any).exec();
      const required = Math.min(this.SKILL_QUIZ_SIZE, available);
      if (required === 0) continue;
      if (questions.length < required) {
        throw new BadRequestException(`Answer all ${required} questions for each skill you selected.`);
      }

      const correct = questions.filter((question) => this.isCorrect(question, answerMap.get(question._id.toString()) ?? '')).length;
      const total = questions.length;
      const percentage = Math.round((correct / total) * 100);
      const passed = percentage >= this.PASSING_THRESHOLD;

      let skillName = skillId;
      try {
        skillName = (await this.skillsService.findOne(skillId)).name;
      } catch {
        // skill deleted; keep the id as its name
      }

      if (passed) {
        await this.skillMasteryService.grantSkill(learnerId, skillId, { source: MasterySource.PLACEMENT_TEST, score: percentage });
        masteredSkillIds.push(skillId);
      } else {
        failedSkillIds.push(skillId);
      }
      verdicts.push({ skillId, skillName, score: correct, total, percentage, passed });
    }

    await this.usersService.markOnboardingComplete(learnerId);
    return { verdicts, masteredSkillIds, failedSkillIds };
  }
}
'@

# ---------------------------------------------------------------- Levels: block deleting a level that courses use
Write-ProjectFile "src/learner-levels/learner-levels.module.ts" @'
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Course, CourseSchema } from '../courses/course.schema';
import { LearnerLevel, LearnerLevelSchema } from './learner-level.schema';
import { PublicLearnerLevelsController } from './learner-levels-public.controller';
import { LearnerLevelsController } from './learner-levels.controller';
import { LearnerLevelsService } from './learner-levels.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: LearnerLevel.name, schema: LearnerLevelSchema },
      { name: Course.name, schema: CourseSchema },
    ]),
  ],
  providers: [LearnerLevelsService],
  controllers: [LearnerLevelsController, PublicLearnerLevelsController],
  exports: [LearnerLevelsService],
})
export class LearnerLevelsModule {}
'@

Write-ProjectFile "src/learner-levels/learner-levels.service.ts" @'
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Course } from '../courses/course.schema';
import { LearnerLevel, LearnerLevelDocument } from './learner-level.schema';
import { CreateLearnerLevelDto, UpdateLearnerLevelDto } from './learner-levels.dto';

@Injectable()
export class LearnerLevelsService {
  constructor(
    @InjectModel(LearnerLevel.name) private readonly levelModel: Model<LearnerLevelDocument>,
    @InjectModel(Course.name) private readonly courseModel: Model<any>,
  ) {}

  findAll(): Promise<LearnerLevelDocument[]> {
    return this.levelModel.find().sort({ order: 1 }).exec();
  }

  findAllActive(): Promise<LearnerLevelDocument[]> {
    return this.levelModel.find({ isActive: true }).sort({ order: 1 }).exec();
  }

  async findOne(id: string): Promise<LearnerLevelDocument> {
    const level = await this.levelModel.findById(id).exec();
    if (!level) throw new NotFoundException('This level does not exist.');
    return level;
  }

  create(dto: CreateLearnerLevelDto): Promise<LearnerLevelDocument> {
    return this.levelModel.create(dto);
  }

  async update(id: string, dto: UpdateLearnerLevelDto): Promise<LearnerLevelDocument> {
    const level = await this.levelModel.findByIdAndUpdate(id, { $set: dto }, { new: true, runValidators: true }).exec();
    if (!level) throw new NotFoundException('This level does not exist.');
    return level;
  }

  /** A level that courses still use can't be deleted. */
  async remove(id: string): Promise<void> {
    const inUse = await this.courseModel.countDocuments({ levelId: new Types.ObjectId(id) }).exec();
    if (inUse > 0) {
      throw new BadRequestException(
        `${inUse} course${inUse === 1 ? ' uses' : 's use'} this level. Move ${inUse === 1 ? 'it' : 'them'} to another level before deleting it.`,
      );
    }
    const result = await this.levelModel.findByIdAndDelete(id).exec();
    if (!result) throw new NotFoundException('This level does not exist.');
  }
}
'@

# ---------------------------------------------------------------- Skills: remove deleted skills from courses
Write-ProjectFile "src/skills/skills.module.ts" @'
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Course, CourseSchema } from '../courses/course.schema';
import { Skill, SkillSchema } from './skill.schema';
import { SkillsController } from './skills.controller';
import { SkillsService } from './skills.service';
import { StudentSkillsController } from './student-skills.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Skill.name, schema: SkillSchema },
      { name: Course.name, schema: CourseSchema },
    ]),
  ],
  providers: [SkillsService],
  controllers: [SkillsController, StudentSkillsController],
  exports: [SkillsService],
})
export class SkillsModule {}
'@

Write-ProjectFile "src/skills/skills.service.ts" @'
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Course } from '../courses/course.schema';
import { Skill, SkillDocument } from './skill.schema';
import { CreateSkillDto, UpdateSkillDto } from './skills.dto';

@Injectable()
export class SkillsService {
  constructor(
    @InjectModel(Skill.name) private readonly skillModel: Model<SkillDocument>,
    @InjectModel(Course.name) private readonly courseModel: Model<any>,
  ) {}

  findAll(): Promise<SkillDocument[]> {
    return this.skillModel.find().populate('impliesSkills', 'name category').sort({ category: 1, name: 1 }).exec();
  }

  async findOne(id: string): Promise<SkillDocument> {
    const skill = await this.skillModel.findById(id).populate('impliesSkills', 'name category').exec();
    if (!skill) throw new NotFoundException('This skill does not exist.');
    return skill;
  }

  findManyByIds(ids: string[]): Promise<SkillDocument[]> {
    return this.skillModel.find({ _id: { $in: ids } }).populate('impliesSkills', 'name category').exec();
  }

  create(dto: CreateSkillDto): Promise<SkillDocument> {
    return this.skillModel.create({ ...dto, impliesSkills: [] });
  }

  async update(id: string, dto: UpdateSkillDto): Promise<SkillDocument> {
    const skill = await this.skillModel
      .findByIdAndUpdate(id, { $set: dto }, { new: true, runValidators: true })
      .populate('impliesSkills', 'name category')
      .exec();
    if (!skill) throw new NotFoundException('This skill does not exist.');
    return skill;
  }

  /** Rejects relationships that would create a loop (A includes B includes A). */
  async validateNoCycle(skillId: string, candidateImpliedIds: string[]): Promise<void> {
    const target = skillId.toString();
    if (candidateImpliedIds.some((id) => id.toString() === target)) {
      throw new BadRequestException('A skill cannot include itself.');
    }

    const allSkills = await this.skillModel.find().lean().exec();
    const graph = new Map<string, string[]>();
    for (const skill of allSkills) {
      graph.set(skill._id.toString(), (skill.impliesSkills ?? []).map((id: any) => id.toString()));
    }
    graph.set(target, candidateImpliedIds.map((id) => id.toString()));

    for (const startId of candidateImpliedIds) {
      const visited = new Set<string>();
      const stack = [startId.toString()];
      while (stack.length > 0) {
        const current = stack.pop()!;
        if (current === target) {
          const start = allSkills.find((skill) => skill._id.toString() === startId);
          throw new BadRequestException(
            `"${start?.name ?? startId}" already includes this skill, directly or through other skills, so it can't be included here.`,
          );
        }
        if (visited.has(current)) continue;
        visited.add(current);
        for (const next of graph.get(current) ?? []) {
          if (!visited.has(next)) stack.push(next);
        }
      }
    }
  }

  async updateRelationships(skillId: string, impliesSkills: string[]): Promise<SkillDocument> {
    const skill = await this.skillModel.findById(skillId).exec();
    if (!skill) throw new NotFoundException('This skill does not exist.');

    await this.validateNoCycle(skillId, impliesSkills);
    skill.impliesSkills = impliesSkills.map((id) => new Types.ObjectId(id));
    await skill.save();
    return this.findOne(skillId);
  }

  /** Expands mastered skills to everything they include, following the chain. */
  async getEffectiveSkills(directSkillIds: (string | Types.ObjectId)[]): Promise<Set<string>> {
    const effective = new Set<string>();
    if (!directSkillIds?.length) return effective;

    const allSkills = await this.skillModel.find().lean().exec();
    const graph = new Map<string, string[]>();
    for (const skill of allSkills) {
      graph.set(skill._id.toString(), (skill.impliesSkills ?? []).map((id: any) => id.toString()));
    }

    const visit = (id: string) => {
      if (effective.has(id)) return;
      effective.add(id);
      for (const next of graph.get(id) ?? []) visit(next);
    };
    for (const id of directSkillIds) visit(id.toString());
    return effective;
  }

  /** Deletes the skill and removes it from other skills and from every course. */
  async remove(id: string): Promise<void> {
    const result = await this.skillModel.findByIdAndDelete(id).exec();
    if (!result) throw new NotFoundException('This skill does not exist.');

    const skillId = new Types.ObjectId(id);
    await this.skillModel.updateMany({ impliesSkills: skillId }, { $pull: { impliesSkills: skillId } as any }).exec();
    await this.courseModel
      .updateMany(
        { $or: [{ requiredSkills: skillId }, { grantedSkills: skillId }] },
        { $pull: { requiredSkills: skillId, grantedSkills: skillId } as any },
      )
      .exec();
  }
}
'@

Write-Host ""
Write-Host "Done. Restart with: npm run start:dev"

