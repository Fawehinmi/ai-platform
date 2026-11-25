import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type ApplicationDocument = HydratedDocument<Application>;

export enum ApplicationStatus {
  /** Submitted; the placement test is next */
  PLACEMENT = 'placement',
  /** Waiting for a decision */
  UNDER_REVIEW = 'under_review',
  /** Offer made; waiting for payment */
  ADMITTED = 'admitted',
  /** Paid and in the cohort */
  ENROLLED = 'enrolled',
  WAITLISTED = 'waitlisted',
  REJECTED = 'rejected',
  WITHDRAWN = 'withdrawn',
  /** The offer wasn't paid in time */
  OFFER_EXPIRED = 'offer_expired',
}

/** Statuses that still count as an open application for the same cohort */
export const OPEN_APPLICATION_STATUSES = [
  ApplicationStatus.PLACEMENT,
  ApplicationStatus.UNDER_REVIEW,
  ApplicationStatus.ADMITTED,
  ApplicationStatus.ENROLLED,
  ApplicationStatus.WAITLISTED,
];

export enum ProgrammingExperience {
  NONE = 'none',
  BEGINNER = 'beginner',
  INTERMEDIATE = 'intermediate',
  ADVANCED = 'advanced',
}

@Schema({ _id: false })
export class ApplicationAnswers {
  @Prop({ default: '' })
  phone: string;

  /** City and state */
  @Prop({ default: '' })
  location: string;

  /** Highest qualification */
  @Prop({ default: '' })
  education: string;

  /** Current work or study */
  @Prop({ default: '' })
  occupation: string;

  @Prop({ type: String, enum: Object.values(ProgrammingExperience), default: ProgrammingExperience.NONE })
  programmingExperience: ProgrammingExperience;

  /** Why they want to join */
  @Prop({ default: '' })
  motivation: string;

  @Prop({ default: '' })
  howHeard: string;
}

export const ApplicationAnswersSchema = SchemaFactory.createForClass(ApplicationAnswers);

@Schema({ _id: false })
export class SkillVerdict {
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  skillId: Types.ObjectId;

  @Prop({ default: '' })
  skillName: string;

  /** The programme level that teaches this skill */
  @Prop({ type: MongooseSchema.Types.ObjectId })
  levelId?: Types.ObjectId;

  @Prop({ default: 0 })
  correct: number;

  @Prop({ default: 0 })
  total: number;

  @Prop({ default: 0 })
  percentage: number;

  @Prop({ default: false })
  passed: boolean;
}

export const SkillVerdictSchema = SchemaFactory.createForClass(SkillVerdict);

@Schema({ _id: false })
export class PlacementResult {
  @Prop()
  takenAt?: Date;

  /** The applicant chose to start from the beginning without the test */
  @Prop({ default: false })
  skipped: boolean;

  @Prop({ type: [SkillVerdictSchema], default: [] })
  verdicts: SkillVerdict[];

  /** Where the test suggests they start */
  @Prop({ type: MongooseSchema.Types.ObjectId, default: null })
  recommendedLevelId?: Types.ObjectId | null;
}

export const PlacementResultSchema = SchemaFactory.createForClass(PlacementResult);

/** An application for a place in a cohort. */
@Schema({ timestamps: true })
export class Application {
  createdAt?: Date;

  updatedAt?: Date;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Programme', required: true })
  programmeId: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Cohort', required: true })
  cohortId: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(ApplicationStatus), default: ApplicationStatus.PLACEMENT })
  status: ApplicationStatus;

  @Prop({ type: ApplicationAnswersSchema, default: () => ({}) })
  answers: ApplicationAnswers;

  @Prop({ type: PlacementResultSchema, default: null })
  placement?: PlacementResult | null;

  /** The level confirmed by staff when admitting */
  @Prop({ type: MongooseSchema.Types.ObjectId, default: null })
  startLevelId?: Types.ObjectId | null;

  /** The place is held until this date */
  @Prop()
  offerExpiresAt?: Date;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'ProgrammeEnrollment', default: null })
  programmeEnrollmentId?: Types.ObjectId | null;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', default: null })
  decidedBy?: Types.ObjectId | null;

  @Prop()
  decidedAt?: Date;

  /** Seen only by staff */
  @Prop({ default: '' })
  staffNote: string;

  /** Sent to the applicant with the decision */
  @Prop({ default: '' })
  messageToApplicant: string;

  @Prop({ default: Date.now })
  submittedAt: Date;

  @Prop()
  withdrawnAt?: Date;
}

export const ApplicationSchema = SchemaFactory.createForClass(Application);
ApplicationSchema.index({ userId: 1, cohortId: 1 });
ApplicationSchema.index({ cohortId: 1, status: 1 });
ApplicationSchema.index({ programmeId: 1, status: 1, submittedAt: -1 });
