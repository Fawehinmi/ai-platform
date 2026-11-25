import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type ClassSessionDocument = HydratedDocument<ClassSession>;

export enum SessionMode {
  ONLINE = 'online',
  PHYSICAL = 'physical',
  HYBRID = 'hybrid',
}

export enum SessionStatus {
  SCHEDULED = 'scheduled',
  CANCELLED = 'cancelled',
}

/** A live class for a cohort */
@Schema({ timestamps: true })
export class ClassSession {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Cohort', required: true })
  cohortId: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Programme', required: true })
  programmeId: Types.ObjectId;

  /** The course this class belongs to, if any */
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Course', default: null })
  courseId?: Types.ObjectId | null;

  @Prop({ required: true, trim: true })
  title: string;

  @Prop({ default: '' })
  description: string;

  @Prop({ required: true })
  startsAt: Date;

  @Prop({ required: true })
  endsAt: Date;

  @Prop({ type: String, enum: Object.values(SessionMode), default: SessionMode.ONLINE })
  mode: SessionMode;

  /** Zoom, Google Meet or Teams link */
  @Prop({ default: '' })
  meetingUrl: string;

  @Prop({ default: '' })
  venue: string;

  /** Added after the class */
  @Prop({ default: '' })
  recordingUrl: string;

  /** Slides or notes for the class */
  @Prop({ default: '' })
  materialsUrl: string;

  @Prop({ type: [{ type: MongooseSchema.Types.ObjectId, ref: 'User' }], default: [] })
  instructors: Types.ObjectId[];

  @Prop({ type: String, enum: Object.values(SessionStatus), default: SessionStatus.SCHEDULED })
  status: SessionStatus;

  @Prop({ default: '' })
  cancelReason: string;

  /** Self check-in. Only staff ever see the code. */
  @Prop()
  checkInCode?: string;

  @Prop()
  checkInClosesAt?: Date;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User' })
  createdBy?: Types.ObjectId;
}

export const ClassSessionSchema = SchemaFactory.createForClass(ClassSession);
ClassSessionSchema.index({ cohortId: 1, startsAt: 1 });
ClassSessionSchema.index({ startsAt: 1 });
