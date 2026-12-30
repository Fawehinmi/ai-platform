import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type NotificationDocument = HydratedDocument<Notification>;

export enum NotificationCategory {
  GRADES = 'grades',
  DEADLINES = 'deadlines',
  ANNOUNCEMENTS = 'announcements',
  DISCUSSION = 'discussion',
  CLASSES = 'classes',
  ADMISSIONS = 'admissions',
  PAYMENTS = 'payments',
  GENERAL = 'general',
}

/** Every kind of notification and the email preference it follows */
export const NOTIFICATION_TYPES = {
  grade_released: NotificationCategory.GRADES,
  work_returned: NotificationCategory.GRADES,
  peer_review_received: NotificationCategory.GRADES,
  deadline_soon: NotificationCategory.DEADLINES,
  announcement: NotificationCategory.ANNOUNCEMENTS,
  forum_reply: NotificationCategory.DISCUSSION,
  answer_accepted: NotificationCategory.DISCUSSION,
  certificate_issued: NotificationCategory.GRADES,
  forum_new_question: NotificationCategory.DISCUSSION,
  question_unanswered: NotificationCategory.DISCUSSION,
  post_moderated: NotificationCategory.DISCUSSION,
  post_reported: NotificationCategory.DISCUSSION,
  class_scheduled: NotificationCategory.CLASSES,
  class_changed: NotificationCategory.CLASSES,
  class_cancelled: NotificationCategory.CLASSES,
  application_update: NotificationCategory.ADMISSIONS,
  payment_due: NotificationCategory.PAYMENTS,
  general: NotificationCategory.GENERAL,
} as const;

export type NotificationType = keyof typeof NOTIFICATION_TYPES;

/** Only sent to learners. Staff who studied here before get no more class, deadline or payment messages. */
export const LEARNER_ONLY_TYPES: readonly NotificationType[] = ['deadline_soon', 'class_scheduled', 'class_changed', 'class_cancelled', 'payment_due'];

const RETENTION_DAYS = 180;

@Schema({ timestamps: { createdAt: true, updatedAt: false } })
export class Notification {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ type: String, enum: Object.keys(NOTIFICATION_TYPES), required: true })
  type: NotificationType;

  @Prop({ type: String, enum: Object.values(NotificationCategory), required: true })
  category: NotificationCategory;

  @Prop({ required: true })
  title: string;

  @Prop({ default: '' })
  body: string;

  /** A path in the app, for example /activities/123 */
  @Prop({ default: '' })
  link: string;

  @Prop({ type: Date, default: null })
  readAt: Date | null;

  @Prop({ type: MongooseSchema.Types.Mixed, default: null })
  meta?: Record<string, unknown> | null;

  createdAt?: Date;
}

export const NotificationSchema = SchemaFactory.createForClass(Notification);
NotificationSchema.index({ userId: 1, createdAt: -1 });
NotificationSchema.index({ userId: 1, readAt: 1 });
NotificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: RETENTION_DAYS * 24 * 60 * 60 });
