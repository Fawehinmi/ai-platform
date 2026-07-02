import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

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
}

export const UserSchema = SchemaFactory.createForClass(User);