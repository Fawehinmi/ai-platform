import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import { LearningMode } from '../programmes/programme.schema';

export type CohortDocument = HydratedDocument<Cohort>;

export enum CohortStatus {
  PLANNED = 'planned',
  /** Accepting applications */
  OPEN = 'open',
  RUNNING = 'running',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
}

/** A group of learners who take a programme together, e.g. "January 2027". */
@Schema({ timestamps: true })
export class Cohort {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Programme', required: true })
  programmeId: Types.ObjectId;

  @Prop({ required: true, trim: true })
  name: string;

  @Prop({ required: true })
  startDate: Date;

  @Prop()
  endDate?: Date;

  @Prop()
  applicationDeadline?: Date;

  @Prop({ type: String, enum: Object.values(LearningMode), default: LearningMode.ONLINE })
  mode: LearningMode;

  /** For physical and hybrid cohorts */
  @Prop({ default: '' })
  venue: string;

  /** e.g. the class schedule or a Zoom or Google Meet link */
  @Prop({ default: '' })
  meetingInfo: string;

  @Prop()
  capacity?: number;

  @Prop({ type: [{ type: MongooseSchema.Types.ObjectId, ref: 'User' }], default: [] })
  coordinators: Types.ObjectId[];

  @Prop({ type: String, enum: Object.values(CohortStatus), default: CohortStatus.PLANNED })
  status: CohortStatus;

  @Prop({ default: '' })
  notes: string;

  /** Full price of a place in naira. 0 means free. */
  @Prop({ default: 0, min: 0 })
  price: number;

  /**
   * 1 means pay in full. 2 or 3 splits the price into equal parts:
   * the first secures the place, the rest fall due monthly from the start date.
   */
  @Prop({ default: 1, min: 1, max: 3 })
  instalmentCount: number;
}

export const CohortSchema = SchemaFactory.createForClass(Cohort);
CohortSchema.index({ programmeId: 1, startDate: -1 });
CohortSchema.index({ coordinators: 1 });
