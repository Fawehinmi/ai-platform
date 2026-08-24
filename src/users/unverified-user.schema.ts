import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type UnverifiedUserDocument = HydratedDocument<UnverifiedUser>;

@Schema({ timestamps: true })
export class UnverifiedUser {
    @Prop({ required: true, unique: true })
    email: string;

    @Prop({ required: true })
    firstName: string;

    @Prop({ required: true })
    lastName: string;

    @Prop({ required: true })
    otpHash: string;

    @Prop({ required: true })
    otpExpiresAt: Date;

    @Prop()
    referralCode?: string;

    @Prop({ default: 0 })
    resendCount: number;
}

export const UnverifiedUserSchema = SchemaFactory.createForClass(UnverifiedUser);
