import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import * as crypto from 'crypto';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import { normalizeRoles, primaryRole, UserRole } from './roles';

export { UserRole };

export type UserDocument = HydratedDocument<User>;

@Schema({ timestamps: true })
export class User {
  @Prop({ required: true, unique: true })
  email: string;

  @Prop()
  firstName?: string;

  @Prop()
  lastName?: string;

  @Prop()
  phone?: string;

  /** Every role this person has */
  @Prop({ type: [String], enum: Object.values(UserRole), default: [UserRole.STUDENT] })
  roles: UserRole[];

  /** The highest of `roles`. Kept in sync automatically for older code. */
  @Prop({ type: String, enum: Object.values(UserRole), default: UserRole.STUDENT, required: true })
  role: UserRole;

  /** Issued when a learner is admitted, e.g. AIBBI/2027/0001 */
  @Prop({ unique: true, sparse: true })
  studentId?: string;

  @Prop({ default: true })
  isActive: boolean;

  @Prop()
  deactivatedAt?: Date;

  @Prop()
  invitedAt?: Date;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User' })
  invitedBy?: Types.ObjectId;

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
UserSchema.index({ roles: 1 });
UserSchema.index({ createdAt: -1 });

UserSchema.pre('save', async function (this: any) {
  if (this.isNew) {
    const today = new Date().toISOString().slice(0, 10);
    if (!this.referralCode) this.referralCode = crypto.randomBytes(4).toString('hex').toUpperCase();
    if (!this.lastStreakDate) this.lastStreakDate = today;
    if (!this.streakCount || this.streakCount < 1) this.streakCount = 1;
    if (!this.longestStreak || this.longestStreak < 1) this.longestStreak = 1;
    if (!this.streakHistory || this.streakHistory.length === 0) this.streakHistory = [today];
  }
  // Keep roles tidy and `role` equal to the highest role
  if (this.isNew || this.isModified('roles')) {
    this.roles = normalizeRoles(this.roles, this.role);
    this.role = primaryRole(this.roles);
  }
});
