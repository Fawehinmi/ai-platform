import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type ActivityAttemptDocument = HydratedDocument<ActivityAttempt>;

export enum AttemptStatus {
  IN_PROGRESS = 'in_progress',
  /** Handed in; some answers wait for staff */
  SUBMITTED = 'submitted',
  /** Fully marked */
  GRADED = 'graded',
}

@Schema({ _id: false })
export class AttemptAnswer {
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  questionId: Types.ObjectId;

  /** A string, or a list of option ids for several-correct-answers questions */
  @Prop({ type: MongooseSchema.Types.Mixed, default: null })
  value: string | string[] | null;

  /** Null means staff must mark it */
  @Prop({ type: Number, default: null })
  autoPoints: number | null;

  /** Staff marks. Override the automatic mark when set. */
  @Prop({ type: Number, default: null })
  manualPoints: number | null;

  @Prop({ type: Boolean, default: null })
  correct: boolean | null;

  @Prop({ default: '' })
  feedback: string;
}
export const AttemptAnswerSchema = SchemaFactory.createForClass(AttemptAnswer);

/** One go at a quiz, timed test or exam */
@Schema({ timestamps: true })
export class ActivityAttempt {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Activity', required: true })
  activityId: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Course', required: true })
  courseId: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ required: true, min: 1 })
  attemptNumber: number;

  @Prop({ type: String, enum: Object.values(AttemptStatus), default: AttemptStatus.IN_PROGRESS })
  status: AttemptStatus;

  @Prop({ required: true })
  startedAt: Date;

  /** When the attempt must be handed in: the time limit or the due date, whichever is sooner */
  @Prop({ type: Date, default: null })
  deadlineAt?: Date | null;

  @Prop()
  submittedAt?: Date;

  /** Submitted automatically because time ran out */
  @Prop({ default: false })
  autoSubmitted: boolean;

  /** The order questions were shown in */
  @Prop({ type: [MongooseSchema.Types.ObjectId], default: [] })
  questionOrder: Types.ObjectId[];

  @Prop({ type: [AttemptAnswerSchema], default: [] })
  answers: AttemptAnswer[];

  @Prop({ default: 0 })
  score: number;

  @Prop({ default: 0 })
  maxScore: number;

  @Prop({ default: 0 })
  percent: number;

  @Prop({ default: false })
  needsMarking: boolean;

  /** Null until fully marked */
  @Prop({ type: Boolean, default: null })
  passed: boolean | null;

  /** Learners only see the score once released */
  @Prop({ default: false })
  released: boolean;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', default: null })
  gradedBy?: Types.ObjectId | null;

  @Prop()
  gradedAt?: Date;
}

export const ActivityAttemptSchema = SchemaFactory.createForClass(ActivityAttempt);
ActivityAttemptSchema.index({ activityId: 1, userId: 1, attemptNumber: 1 });
ActivityAttemptSchema.index({ courseId: 1, userId: 1 });
ActivityAttemptSchema.index({ activityId: 1, needsMarking: 1, status: 1 });
// Only one attempt in progress per learner per activity
ActivityAttemptSchema.index(
  { activityId: 1, userId: 1 },
  { unique: true, partialFilterExpression: { status: AttemptStatus.IN_PROGRESS } },
);
