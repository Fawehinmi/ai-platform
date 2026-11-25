import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type CourseDocument = HydratedDocument<Course>;

@Schema({ timestamps: true })
export class Course {
  /** Difficulty (Beginner, Intermediate, Advanced). Stored as a learner level. */
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'LearnerLevel', required: true })
  levelId: Types.ObjectId;

  @Prop({ required: true, trim: true })
  title: string;

  @Prop({ trim: true })
  description?: string;

  @Prop()
  thumbnail?: string;

  @Prop({ default: 1 })
  order: number;

  /** In naira. 0 means free. */
  @Prop({ default: 0, min: 0 })
  price: number;

  @Prop({ default: false })
  isPublished: boolean;

  @Prop({ type: [{ type: MongooseSchema.Types.ObjectId, ref: 'Skill' }], default: [] })
  requiredSkills: Types.ObjectId[];

  @Prop({ type: [{ type: MongooseSchema.Types.ObjectId, ref: 'Skill' }], default: [] })
  grantedSkills: Types.ObjectId[];

  /** The programme this course is part of. Empty for standalone short courses. */
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Programme', default: null })
  programmeId?: Types.ObjectId | null;

  /** The programme level (stage) this course sits in */
  @Prop({ type: MongooseSchema.Types.ObjectId, default: null })
  programmeLevelId?: Types.ObjectId | null;

  /** When true, only students of the course's programme can take it. It can't be bought on its own. */
  @Prop({ default: false })
  programmeOnly: boolean;

  @Prop({ type: [{ type: MongooseSchema.Types.ObjectId, ref: 'User' }], default: [] })
  instructors: Types.ObjectId[];

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User' })
  createdBy?: Types.ObjectId;

  /** Grade weights (percent) and pass mark. Empty means the platform defaults from Settings. */
  @Prop({ type: Object, default: null })
  grading?: { weights: { quizzes: number; assignments: number; project: number; exam: number }; passMark: number } | null;
}

export const CourseSchema = SchemaFactory.createForClass(Course);
CourseSchema.index({ isPublished: 1, order: 1 });
CourseSchema.index({ programmeId: 1, programmeLevelId: 1 });
CourseSchema.index({ instructors: 1 });
