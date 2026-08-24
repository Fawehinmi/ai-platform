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

    @Prop({ unique: true, sparse: true })
    referralCode?: string;

    @Prop({ type: Types.ObjectId, ref: 'User', default: null })
    referredBy?: Types.ObjectId;

    @Prop({ default: 0 })
    streakCount: number;

    @Prop({ default: 0 })
    longestStreak: number;

    @Prop({ type: String, default: null })
    lastStreakDate?: string;

    @Prop({ type: [String], default: [] })
    streakHistory: string[];
}

export const UserSchema = SchemaFactory.createForClass(User);

// Auto-generate a unique referral code before saving a new document
UserSchema.pre('save', async function (this: any) {
    if (this.isNew && !this.referralCode) {
        this.referralCode = crypto.randomBytes(4).toString('hex').toUpperCase(); // e.g. A3F9C1B2
    }
});