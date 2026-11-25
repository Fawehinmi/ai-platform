import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type ProgrammeEnrollmentDocument = HydratedDocument<ProgrammeEnrollment>;

export enum ProgrammeTrack {
  SELF_PACED = 'self_paced',
  COHORT = 'cohort',
}

export enum ProgrammeEnrollmentStatus {
  /** Created (e.g. admitted, or checkout started), not paid yet */
  AWAITING_PAYMENT = 'awaiting_payment',
  ACTIVE = 'active',
  /** An instalment is more than 14 days late. Course access is paused. */
  PAYMENT_OVERDUE = 'payment_overdue',
  /** The access period ended. Can be renewed. */
  EXPIRED = 'expired',
  COMPLETED = 'completed',
  WITHDRAWN = 'withdrawn',
  /** Replaced by a cohort enrollment after an upgrade */
  UPGRADED = 'upgraded',
}

/** One part of the price. A full payment is a single instalment. */
@Schema({ _id: false })
export class Instalment {
  @Prop({ required: true, min: 1 })
  number: number;

  /** In naira */
  @Prop({ required: true, min: 0 })
  amount: number;

  @Prop({ required: true })
  dueDate: Date;

  @Prop()
  paidAt?: Date;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Payment' })
  paymentId?: Types.ObjectId;

  /** When the last reminder email was sent */
  @Prop()
  remindedAt?: Date;
}

export const InstalmentSchema = SchemaFactory.createForClass(Instalment);

/** A learner's place in a programme, either self-paced or in a cohort. */
@Schema({ timestamps: true })
export class ProgrammeEnrollment {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Programme', required: true })
  programmeId: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(ProgrammeTrack), required: true })
  track: ProgrammeTrack;

  /** Only for the cohort track */
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Cohort', default: null })
  cohortId?: Types.ObjectId | null;

  /** The application that led to this place (cohort track) */
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Application', default: null })
  applicationId?: Types.ObjectId | null;

  @Prop({ type: String, enum: Object.values(ProgrammeEnrollmentStatus), default: ProgrammeEnrollmentStatus.AWAITING_PAYMENT })
  status: ProgrammeEnrollmentStatus;

  /** The programme level the learner starts at, from the placement test */
  @Prop({ type: MongooseSchema.Types.ObjectId, default: null })
  startLevelId?: Types.ObjectId | null;

  /** The level the learner is on now. Moves up as they progress (Phase 6). */
  @Prop({ type: MongooseSchema.Types.ObjectId, default: null })
  currentLevelId?: Types.ObjectId | null;

  /** Full price agreed at the time of enrolling, in naira */
  @Prop({ required: true, min: 0 })
  totalPrice: number;

  /** Total paid so far, in naira */
  @Prop({ default: 0, min: 0 })
  amountPaid: number;

  @Prop({ type: [InstalmentSchema], default: [] })
  instalments: Instalment[];

  @Prop()
  activatedAt?: Date;

  /** Course access ends after this date (self-paced and after a cohort ends) */
  @Prop()
  accessExpiresAt?: Date;

  @Prop()
  completedAt?: Date;

  @Prop()
  withdrawnAt?: Date;

  /** When the "access ends soon" email was sent. Cleared on renewal. */
  @Prop()
  expiryRemindedAt?: Date;

  /** For a cohort enrollment created by upgrading: the self-paced enrollment it replaced */
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'ProgrammeEnrollment', default: null })
  upgradedFromId?: Types.ObjectId | null;
}

export const ProgrammeEnrollmentSchema = SchemaFactory.createForClass(ProgrammeEnrollment);
ProgrammeEnrollmentSchema.index({ userId: 1, programmeId: 1 });
ProgrammeEnrollmentSchema.index({ programmeId: 1, status: 1 });
ProgrammeEnrollmentSchema.index({ cohortId: 1, status: 1 });
