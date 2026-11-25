import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type AnnouncementDocument = HydratedDocument<Announcement>;

export enum AnnouncementScope {
  COURSE = 'course',
  COHORT = 'cohort',
  PROGRAMME = 'programme',
  EVERYONE = 'everyone',
}

@Schema({ timestamps: true })
export class Announcement {
  @Prop({ required: true, trim: true })
  title: string;

  /** Markdown */
  @Prop({ required: true })
  body: string;

  @Prop({ type: String, enum: Object.values(AnnouncementScope), required: true })
  scope: AnnouncementScope;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Course', default: null })
  courseId?: Types.ObjectId | null;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Cohort', default: null })
  cohortId?: Types.ObjectId | null;

  /** Set for programme and cohort announcements, and for course announcements in a programme */
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Programme', default: null })
  programmeId?: Types.ObjectId | null;

  /** "Python for AI", "January 2027 cohort", shown to readers */
  @Prop({ default: '' })
  audienceLabel: string;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  authorId: Types.ObjectId;

  @Prop({ default: false })
  pinned: boolean;

  @Prop({ default: true })
  emailed: boolean;

  @Prop({ default: 0 })
  recipientsCount: number;

  @Prop({ type: Date, default: null })
  editedAt?: Date | null;

  createdAt?: Date;
}

export const AnnouncementSchema = SchemaFactory.createForClass(Announcement);
AnnouncementSchema.index({ scope: 1, courseId: 1, createdAt: -1 });
AnnouncementSchema.index({ scope: 1, cohortId: 1, createdAt: -1 });
AnnouncementSchema.index({ scope: 1, programmeId: 1, createdAt: -1 });
AnnouncementSchema.index({ pinned: -1, createdAt: -1 });
