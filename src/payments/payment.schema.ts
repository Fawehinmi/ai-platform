import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types, Schema as MongooseSchema } from 'mongoose';

export type PaymentDocument = HydratedDocument<Payment>;

export enum PaymentType {
    COURSE = 'course',
}

export enum PaymentStatus {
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

    @Prop({ type: Number, required: true })
    amount: number;

    @Prop({
        type: String,
        enum: Object.values(PaymentStatus),
        default: PaymentStatus.SUCCESS,
    })
    status: PaymentStatus;
}

export const PaymentSchema = SchemaFactory.createForClass(Payment);
PaymentSchema.index({ userId: 1, createdAt: -1 });
