import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type DiscussionReportDocument = HydratedDocument<DiscussionReport>;

export enum ReportReason {
  SPAM = 'spam',
  ABUSE = 'abuse',
  OFF_TOPIC = 'off_topic',
  CHEATING = 'cheating',
  OTHER = 'other',
}

export enum ReportStatus {
  OPEN = 'open',
  RESOLVED = 'resolved',
  DISMISSED = 'dismissed',
}

@Schema({ timestamps: true })
export class DiscussionReport {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'DiscussionThread', required: true })
  threadId: Types.ObjectId;

  /** Empty when the thread itself was reported */
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'DiscussionReply', default: null })
  replyId: Types.ObjectId | null;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Course', default: null })
  courseId?: Types.ObjectId | null;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Cohort', default: null })
  cohortId?: Types.ObjectId | null;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  reporterId: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(ReportReason), required: true })
  reason: ReportReason;

  @Prop({ default: '' })
  note: string;

  @Prop({ type: String, enum: Object.values(ReportStatus), default: ReportStatus.OPEN })
  status: ReportStatus;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', default: null })
  resolvedBy?: Types.ObjectId | null;

  @Prop()
  resolvedAt?: Date;

  createdAt?: Date;
}

export const DiscussionReportSchema = SchemaFactory.createForClass(DiscussionReport);
DiscussionReportSchema.index({ reporterId: 1, threadId: 1, replyId: 1 }, { unique: true });
DiscussionReportSchema.index({ status: 1, courseId: 1, createdAt: 1 });
DiscussionReportSchema.index({ status: 1, cohortId: 1, createdAt: 1 });
DiscussionReportSchema.index({ threadId: 1, replyId: 1, status: 1 });
