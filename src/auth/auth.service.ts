import { Injectable, UnauthorizedException, BadRequestException, ConflictException } from '@nestjs/common';
import { UsersService } from '../users/users.service';
import * as bcrypt from 'bcrypt';
import { randomInt } from 'crypto';
import { MailService } from 'src/mailer/mail.service';
import { JwtService } from '@nestjs/jwt';
import { SignInDto, SignUpDto, VerifyOtpDto, ProviderAuthDto } from './auth.dto';
import { UserDocument } from 'src/users/users.schema';

@Injectable()
export class AuthService {
    constructor(
        private readonly usersService: UsersService,
        private readonly mailService: MailService,
        private jwtService: JwtService
    ) { }

    async signUp(signUpDto: SignUpDto): Promise<{ message: string }> {
        const { email, firstName, lastName, referralCode } = signUpDto;
        const existingUser = await this.usersService.findOne(email);
        if (existingUser) {
            throw new ConflictException('Email is already registered');
        }

        const otp = randomInt(100000, 1000000).toString();
        console.log(otp, "sign up otp");
        const otpHash = await bcrypt.hash(otp, 10);
        const otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);

        await this.usersService.createOrUpdateUnverified(
            email,
            firstName,
            lastName,
            otpHash,
            otpExpiresAt,
            referralCode,
        );

        // await this.mailService.sendOtp(email, otp);
        return { message: 'OTP sent to your email' };
    }

    async signIn(signInDto: SignInDto): Promise<{ message: string }> {
        const { email } = signInDto;
        const user = await this.usersService.findOne(email);
        if (!user) {
            throw new BadRequestException('User not found. Please sign up first.');
        }

        const otp = randomInt(100000, 1000000).toString();
        console.log(otp, "sign in otp");
        user.otpHash = await bcrypt.hash(otp, 10);
        user.otpExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
        await user.save();

        // await this.mailService.sendOtp(email, otp);
        return { message: 'OTP sent to your email' };
    }

    async verifyOtp(VerifyOtpDto: VerifyOtpDto): Promise<any> {
        const { email, otp } = VerifyOtpDto;

        const unverifiedUser = await this.usersService.findUnverified(email);
        if (unverifiedUser) {
            await this.verifyOtpHelper(unverifiedUser.otpHash, unverifiedUser.otpExpiresAt, otp);

            // Resolve referrer if a referral code was stored
            let referredById: string | undefined;
            if (unverifiedUser.referralCode) {
                const referrer = await this.usersService.findByReferralCode(unverifiedUser.referralCode);
                if (referrer) {
                    referredById = (referrer._id as any).toString();
                }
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
            await this.usersService.recordDailyStreak((user._id as any).toString());

            return this.issueToken(user, true);
        }
        const user = await this.usersService.findOne(email);
        if (user) {
            await this.verifyOtpHelper(user.otpHash, user.otpExpiresAt, otp);

            user.isVerified = true;
            user.otpHash = undefined;
            user.otpExpiresAt = undefined;
            await user.save();

            await this.usersService.recordDailyStreak((user._id as any).toString());

            return this.issueToken(user, false);
        }
        throw new UnauthorizedException('Invalid or expired OTP');
    }

    async providerAuth(providerAuthDto: ProviderAuthDto): Promise<any> {
        const { email, firstName, lastName } = providerAuthDto;

        const user = await this.usersService.findOne(email);
        if (user) {
            await this.usersService.recordDailyStreak((user._id as any).toString());
            return this.issueToken(user, false);
        }

        const newUser = await this.usersService.create(email, firstName, lastName);
        newUser.isVerified = true;
        await newUser.save();

        await this.usersService.recordDailyStreak((newUser._id as any).toString());

        return this.issueToken(newUser, true);
    }

    private async issueToken(
        user: UserDocument,
        newUser: boolean,
    ): Promise<{ access_token: string; newUser: boolean }> {
        const payload = {
            sub: user._id,
            email: user.email,
            role: user.role,
            onboardingCompleted: user.onboardingCompleted,
        };
        return {
            access_token: await this.jwtService.signAsync(payload),
            newUser,
        };
    }

    private async verifyOtpHelper(otpHash?: string, otpExpiresAt?: Date, otp?: string): Promise<void> {
        if (!otpHash || !otpExpiresAt) {
            throw new UnauthorizedException('Invalid or expired OTP');
        }
        if (otpExpiresAt < new Date()) {
            throw new UnauthorizedException('OTP has expired');
        }
        const isMatch = await bcrypt.compare(otp, otpHash);
        if (!isMatch) {
            throw new UnauthorizedException('Invalid OTP');
        }
    }
}