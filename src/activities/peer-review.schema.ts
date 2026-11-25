import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import { RubricScore, RubricScoreSchema } from './submission.schema';

export type PeerReviewDocument = HydratedDocument<PeerReview>;

export enum PeerReviewStatus {
  ASSIGNED = 'assigned',
  COMPLETED = 'completed',
  /** Not finished in time; the reviewer can ask for another */
  EXPIRED = 'expired',
}

/** One learner reviewing another learner's project */
@Schema({ timestamps: true })
export class PeerReview {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Submission', required: true }) submissionId: Types.ObjectId;
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Activity', required: true }) activityId: Types.ObjectId;
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Course', required: true }) courseId: Types.ObjectId;
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true }) reviewerId: Types.ObjectId;
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true }) revieweeId: Types.ObjectId;

  /** The submission version reviewed */
  @Prop({ required: true }) version: number;

  @Prop({ type: String, enum: Object.values(PeerReviewStatus), default: PeerReviewStatus.ASSIGNED }) status: PeerReviewStatus;

  @Prop({ type: [RubricScoreSchema], default: [] }) rubricScores: RubricScore[];
  @Prop({ type: Number, default: null }) points: number | null;
  @Prop({ default: '' }) comment: string;

  @Prop({ required: true }) assignedAt: Date;
  @Prop({ required: true }) expiresAt: Date;
  @Prop() completedAt?: Date;
}

export const PeerReviewSchema = SchemaFactory.createForClass(PeerReview);
PeerReviewSchema.index({ submissionId: 1, reviewerId: 1 }, { unique: true });
PeerReviewSchema.index({ activityId: 1, reviewerId: 1, status: 1 });
PeerReviewSchema.index({ status: 1, expiresAt: 1 });
