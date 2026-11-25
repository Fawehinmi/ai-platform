import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { normalizeRoles, primaryRole, UserRole } from './roles';
import { UnverifiedUser, UnverifiedUserDocument } from './unverified-user.schema';
import { User, UserDocument } from './users.schema';

@Injectable()
export class UsersService implements OnApplicationBootstrap {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(UnverifiedUser.name) private readonly unverifiedUserModel: Model<UnverifiedUserDocument>,
  ) {}

  async onApplicationBootstrap() {
    await this.migrateRoles();
    await this.ensureSuperAdmin();
  }

  /** Accounts from before multiple roles get a roles list from their old single role. */
  private async migrateRoles(): Promise<void> {
    const legacy = await this.userModel
      .find({ $or: [{ roles: { $exists: false } }, { roles: { $size: 0 } }] } as any)
      .select('_id role')
      .lean()
      .exec();
    if (legacy.length === 0) return;

    await this.userModel.bulkWrite(
      legacy.map((user: any) => {
        const roles = normalizeRoles(null, user.role);
        return { updateOne: { filter: { _id: user._id }, update: { $set: { roles, role: primaryRole(roles) } } } };
      }) as any,
    );
    this.logger.log(`Added the roles list to ${legacy.length} existing account(s).`);
  }

  /** Makes DEFAULT_ADMIN_EMAIL the super admin if there isn't one yet. */
  private async ensureSuperAdmin(): Promise<void> {
    const exists = await this.userModel.exists({ roles: UserRole.SUPER_ADMIN } as any);
    if (exists) return;

    const email = process.env.DEFAULT_ADMIN_EMAIL?.trim();
    if (!email) {
      this.logger.warn('There is no super admin and DEFAULT_ADMIN_EMAIL is not set, so none was created.');
      return;
    }

    const existing = await this.userModel.findOne({ email }).exec();
    if (existing) {
      existing.roles = normalizeRoles([...normalizeRoles(existing.roles, existing.role), UserRole.SUPER_ADMIN, UserRole.ADMIN]);
      existing.isActive = true;
      existing.isVerified = true;
      await existing.save();
      this.logger.log(`${email} is now the super admin.`);
      return;
    }

    await this.userModel.create({
      email,
      firstName: 'Super',
      lastName: 'Admin',
      roles: [UserRole.SUPER_ADMIN, UserRole.ADMIN],
      isVerified: true,
      isActive: true,
    });
    this.logger.log(`Created the super admin account: ${email}`);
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
