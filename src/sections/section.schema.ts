import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type SectionDocument = HydratedDocument<Section>;

/** A module of a course, usually one week of teaching. */
@Schema({ timestamps: true })
export class Section {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Course', required: true })
  courseId: Types.ObjectId;

  @Prop({ required: true, trim: true })
  title: string;

  @Prop({ trim: true })
  description?: string;

  @Prop({ required: true, default: 1 })
  order: number;

  /** Teaching week, e.g. 1 for "Week 1". Empty for modules not tied to a week. */
  @Prop({ type: Number, default: null, min: 1 })
  weekNumber?: number | null;

  @Prop({ default: false })
  isPublished: boolean;
}

export const SectionSchema = SchemaFactory.createForClass(Section);
SectionSchema.index({ courseId: 1, order: 1 });
