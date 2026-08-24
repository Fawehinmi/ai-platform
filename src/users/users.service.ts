import { Injectable, OnApplicationBootstrap, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { User, UserDocument, UserRole } from './users.schema';
import { UnverifiedUser, UnverifiedUserDocument } from './unverified-user.schema';

@Injectable()
export class UsersService implements OnApplicationBootstrap {
    private readonly logger = new Logger(UsersService.name);

    constructor(
        @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
        @InjectModel(UnverifiedUser.name) private readonly unverifiedUserModel: Model<UnverifiedUserDocument>,
    ) { }

    async onApplicationBootstrap() {
        const adminExists = await this.userModel.exists({ role: UserRole.ADMIN });
        if (!adminExists) {
            const adminEmail = process.env.DEFAULT_ADMIN_EMAIL || 'admin@aiwiz.com';
            const admin = new this.userModel({
                email: adminEmail,
                firstName: 'Super',
                lastName: 'Admin',
                role: UserRole.ADMIN,
                isVerified: true,
                isActive: true,
            });
            await admin.save();
            this.logger.log(`Created default admin user: ${adminEmail}`);
        }
    }

    async findOne(email: string): Promise<UserDocument | null> {
        return this.userModel.findOne({ email }).exec();
    }

    async create(
        email: string,
        firstName?: string,
        lastName?: string,
        referredById?: string,
    ): Promise<UserDocument> {
        const userData: any = { email, firstName, lastName };
        if (referredById) {
            const { Types } = await import('mongoose');
            userData.referredBy = new Types.ObjectId(referredById);
        }
        const user = new this.userModel(userData);
        return user.save();
    }

    async createOrUpdateUnverified(
        email: string,
        firstName: string,
        lastName: string,
        otpHash: string,
        otpExpiresAt: Date,
        referralCode?: string,
    ): Promise<UnverifiedUserDocument> {
        const setData: any = { firstName, lastName, otpHash, otpExpiresAt };
        if (referralCode) {
            setData.referralCode = referralCode;
        }
        return this.unverifiedUserModel
            .findOneAndUpdate(
                { email },
                {
                    $set: setData,
                    $setOnInsert: { createdAt: new Date() },
                    $inc: { resendCount: 1 },
                },
                { upsert: true, returnDocument: 'after' },
            )
            .exec();
    }

    async findUnverified(email: string): Promise<UnverifiedUserDocument | null> {
        return this.unverifiedUserModel.findOne({ email }).exec();
    }

    async deleteUnverified(email: string): Promise<any> {
        return this.unverifiedUserModel.deleteOne({ email }).exec();
    }

    async updateUserLevel(userId: string, levelId: string): Promise<UserDocument | null> {
        return this.userModel.findByIdAndUpdate(
            userId,
            { levelId, onboardingCompleted: true },
            { new: true }
        ).exec();
    }

    async findByReferralCode(code: string): Promise<UserDocument | null> {
        return this.userModel.findOne({ referralCode: code.toUpperCase() }).exec();
    }

    async findById(userId: string): Promise<UserDocument | null> {
        return this.userModel.findById(userId).exec();
    }

    /**
     * Record a daily login streak for the user.
     * Evaluates whether the login is consecutive, same-day, or broken.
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
            return {
                streakCount: 0,
                longestStreak: 0,
                lastStreakDate: '',
                streakHistory: [],
                isNewStreakToday: false,
            };
        }

        const now = new Date();
        const today = now.toISOString().slice(0, 10); // YYYY-MM-DD in UTC

        // Calculate yesterday in UTC
        const yesterdayDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
        const yesterday = yesterdayDate.toISOString().slice(0, 10);

        let isNewStreakToday = false;
        let streakCount = user.streakCount || 0;
        let longestStreak = user.longestStreak || 0;
        const streakHistory = Array.isArray(user.streakHistory) ? [...user.streakHistory] : [];

        if (user.lastStreakDate === today) {
            // Already logged in today
            isNewStreakToday = false;
        } else if (user.lastStreakDate === yesterday) {
            // Consecutive day login!
            streakCount = streakCount + 1;
            isNewStreakToday = true;
        } else {
            // Broken streak or first login
            streakCount = 1;
            isNewStreakToday = true;
        }

        longestStreak = Math.max(longestStreak, streakCount);

        if (isNewStreakToday) {
            if (!streakHistory.includes(today)) {
                streakHistory.push(today);
            }
            // Keep last 30 entries
            if (streakHistory.length > 30) {
                streakHistory.splice(0, streakHistory.length - 30);
            }

            user.streakCount = streakCount;
            user.longestStreak = longestStreak;
            user.lastStreakDate = today;
            user.streakHistory = streakHistory;
        }

        user.lastLogin = now;
        await user.save();

        return {
            streakCount: user.streakCount || streakCount,
            longestStreak: user.longestStreak || longestStreak,
            lastStreakDate: user.lastStreakDate || today,
            streakHistory: user.streakHistory || streakHistory,
            isNewStreakToday,
        };
    }

    /**
     * Get current streak info without mutating.
     */
    async getDailyStreak(userId: string) {
        const user = await this.userModel.findById(userId);
        if (!user) {
            return {
                streakCount: 0,
                longestStreak: 0,
                lastStreakDate: '',
                streakHistory: [],
                isNewStreakToday: false,
            };
        }

        const now = new Date();
        const today = now.toISOString().slice(0, 10);
        const yesterdayDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1));
        const yesterday = yesterdayDate.toISOString().slice(0, 10);

        let currentStreak = user.streakCount || 0;
        // If last streak date is older than yesterday, the active streak has reset to 0 until next login
        if (user.lastStreakDate && user.lastStreakDate !== today && user.lastStreakDate !== yesterday) {
            currentStreak = 0;
        }

        return {
            streakCount: currentStreak,
            longestStreak: user.longestStreak || 0,
            lastStreakDate: user.lastStreakDate || null,
            streakHistory: user.streakHistory || [],
            isNewStreakToday: user.lastStreakDate === today,
        };
    }
}