import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type PaymentDocument = HydratedDocument<Payment>;

export enum PaymentType {
  COURSE = 'course',
  PROGRAMME = 'programme',
}

export enum PaymentPurpose {
  /** A full payment or one part of an instalment plan */
  INSTALMENT = 'instalment',
  /** Extends programme access by another period */
  RENEWAL = 'renewal',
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

  @Prop({ type: String, enum: Object.values(PaymentType), default: PaymentType.COURSE, required: true })
  type: PaymentType;

  // Course payments
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Course', default: null })
  courseId: Types.ObjectId;

  // Programme payments
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Programme', default: null })
  programmeId?: Types.ObjectId | null;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Cohort', default: null })
  cohortId?: Types.ObjectId | null;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'ProgrammeEnrollment', default: null })
  programmeEnrollmentId?: Types.ObjectId | null;

  @Prop({ type: String, enum: Object.values(PaymentPurpose), default: null })
  purpose?: PaymentPurpose | null;

  @Prop()
  instalmentNumber?: number;

  /** What the payment was for, e.g. "Applied AI Diploma, January 2027 cohort, part 1 of 3" */
  @Prop({ default: '' })
  description: string;

  @Prop({ required: true, unique: true, trim: true })
  reference: string;

  /** Expected price while pending, amount actually paid once successful (in naira) */
  @Prop({ type: Number, required: true })
  amount: number;

  @Prop({ default: 'NGN' })
  currency: string;

  @Prop({ type: String, enum: Object.values(PaymentStatus), default: PaymentStatus.PENDING })
  status: PaymentStatus;

  @Prop()
  paidAt?: Date;

  /** When the payment's effect (access, enrollment) was applied. Makes sure it happens once. */
  @Prop()
  appliedAt?: Date;
}

export const PaymentSchema = SchemaFactory.createForClass(Payment);
PaymentSchema.index({ userId: 1, createdAt: -1 });
PaymentSchema.index({ status: 1, createdAt: -1 });
PaymentSchema.index({ programmeEnrollmentId: 1 });
