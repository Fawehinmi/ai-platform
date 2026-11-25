import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type DiscussionThreadDocument = HydratedDocument<DiscussionThread>;

export enum DiscussionSpace {
  COURSE = 'course',
  COHORT = 'cohort',
}

export enum ThreadKind {
  QUESTION = 'question',
  DISCUSSION = 'discussion',
}

@Schema({ timestamps: true })
export class DiscussionThread {
  @Prop({ type: String, enum: Object.values(DiscussionSpace), required: true })
  space: DiscussionSpace;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Course', default: null })
  courseId?: Types.ObjectId | null;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Cohort', default: null })
  cohortId?: Types.ObjectId | null;

  /** Optional: the lesson or activity the thread is about */
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Lesson', default: null })
  lessonId?: Types.ObjectId | null;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Activity', default: null })
  activityId?: Types.ObjectId | null;

  @Prop({ type: String, enum: Object.values(ThreadKind), default: ThreadKind.QUESTION })
  kind: ThreadKind;

  @Prop({ required: true, trim: true })
  title: string;

  /** Markdown */
  @Prop({ required: true })
  body: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  authorId: Types.ObjectId;

  /** "Instructor", "Coordinator" or "Staff" when a staff member posted */
  @Prop({ type: String, default: null })
  staffLabel: string | null;

  @Prop({ default: 0 })
  replyCount: number;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'DiscussionReply', default: null })
  acceptedReplyId?: Types.ObjectId | null;

  @Prop({ default: false })
  pinned: boolean;

  @Prop({ default: false })
  locked: boolean;

  @Prop({ default: false })
  hidden: boolean;

  @Prop({ default: '' })
  hiddenReason: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', default: null })
  hiddenBy?: Types.ObjectId | null;

  @Prop({ type: Date, default: () => new Date() })
  lastActivityAt: Date;

  @Prop({ type: Date, default: null })
  editedAt?: Date | null;

  /** When staff were reminded that this question is still unanswered */
  @Prop({ type: Date, default: null })
  staffNudgedAt?: Date | null;

  createdAt?: Date;
}

export const DiscussionThreadSchema = SchemaFactory.createForClass(DiscussionThread);
DiscussionThreadSchema.index({ space: 1, courseId: 1, pinned: -1, lastActivityAt: -1 });
DiscussionThreadSchema.index({ space: 1, cohortId: 1, pinned: -1, lastActivityAt: -1 });
DiscussionThreadSchema.index({ lessonId: 1 });
DiscussionThreadSchema.index({ activityId: 1 });
DiscussionThreadSchema.index({ authorId: 1, createdAt: -1 });
DiscussionThreadSchema.index({ title: 'text', body: 'text' });
