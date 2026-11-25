import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type SubmissionDocument = HydratedDocument<Submission>;

export enum SubmissionStatus {
  SUBMITTED = 'submitted',
  /** Sent back to the learner for changes */
  RETURNED = 'returned',
  GRADED = 'graded',
}

export enum ReviewMode {
  INSTRUCTOR = 'instructor',
  /** Self-paced learners: reviewed by two other learners */
  PEER = 'peer',
}

@Schema({ _id: false })
export class SubmittedFile {
  @Prop({ required: true }) url: string;
  @Prop({ required: true }) name: string;
  @Prop() sizeBytes?: number;
  @Prop() format?: string;
}
export const SubmittedFileSchema = SchemaFactory.createForClass(SubmittedFile);

@Schema({ _id: false })
export class SubmittedLink {
  @Prop({ required: true }) url: string;
  @Prop({ default: '' }) label: string;
}
export const SubmittedLinkSchema = SchemaFactory.createForClass(SubmittedLink);

/** One handing-in. Earlier versions are kept in history. */
@Schema({ _id: false })
export class SubmissionVersion {
  @Prop({ required: true, min: 1 }) version: number;
  @Prop({ type: [SubmittedFileSchema], default: [] }) files: SubmittedFile[];
  @Prop({ type: [SubmittedLinkSchema], default: [] }) links: SubmittedLink[];
  @Prop({ default: '' }) text: string;
  @Prop({ required: true }) submittedAt: Date;
  @Prop({ default: false }) isLate: boolean;
  @Prop({ default: 0 }) lateDays: number;
}
export const SubmissionVersionSchema = SchemaFactory.createForClass(SubmissionVersion);

@Schema({ _id: false })
export class RubricScore {
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true }) criterionId: Types.ObjectId;
  @Prop({ required: true, min: 0 }) points: number;
  @Prop({ default: '' }) comment: string;
}
export const RubricScoreSchema = SchemaFactory.createForClass(RubricScore);

@Schema({ _id: false })
export class SubmissionGrade {
  @Prop({ type: [RubricScoreSchema], default: [] }) rubricScores: RubricScore[];
  /** Before any late penalty */
  @Prop({ required: true }) rawPoints: number;
  @Prop({ default: 0 }) penaltyPercent: number;
  @Prop({ default: false }) penaltyWaived: boolean;
  @Prop({ required: true }) finalPoints: number;
  @Prop({ required: true }) maxPoints: number;
  @Prop({ required: true }) percent: number;
  @Prop({ required: true }) passed: boolean;
  @Prop({ default: '' }) feedback: string;
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User' }) gradedBy?: Types.ObjectId;
  @Prop() gradedAt?: Date;
  /** Learners only see the grade once released */
  @Prop({ default: false }) released: boolean;
  @Prop() releasedAt?: Date;
}
export const SubmissionGradeSchema = SchemaFactory.createForClass(SubmissionGrade);

/** A learner's work for an assignment, coding assignment, lab report or project */
@Schema({ timestamps: true })
export class Submission {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Activity', required: true }) activityId: Types.ObjectId;
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Course', required: true }) courseId: Types.ObjectId;
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true }) userId: Types.ObjectId;

  /** Set for cohort learners */
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Cohort', default: null }) cohortId?: Types.ObjectId | null;

  @Prop({ type: String, enum: Object.values(ReviewMode), default: ReviewMode.INSTRUCTOR }) reviewMode: ReviewMode;

  /** Peer review didn't finish in time, so an instructor marks it */
  @Prop({ default: false }) peerFallback: boolean;

  @Prop({ type: String, enum: Object.values(SubmissionStatus), default: SubmissionStatus.SUBMITTED }) status: SubmissionStatus;

  @Prop({ type: SubmissionVersionSchema, required: true }) current: SubmissionVersion;
  @Prop({ type: [SubmissionVersionSchema], default: [] }) history: SubmissionVersion[];

  /** The learner's due date when they handed in */
  @Prop({ type: Date, default: null }) dueAt?: Date | null;

  @Prop({ default: 0 }) returnedCount: number;
  @Prop({ default: '' }) returnNote: string;

  @Prop({ type: SubmissionGradeSchema, default: null }) grade?: SubmissionGrade | null;
}

export const SubmissionSchema = SchemaFactory.createForClass(Submission);
SubmissionSchema.index({ activityId: 1, userId: 1 }, { unique: true });
SubmissionSchema.index({ courseId: 1, status: 1, 'current.submittedAt': 1 });
SubmissionSchema.index({ userId: 1, courseId: 1 });
