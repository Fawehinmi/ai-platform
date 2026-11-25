import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type EnrollmentDocument = HydratedDocument<Enrollment>;

export enum EnrollmentStatus {
  ACTIVE = 'ACTIVE',
  COMPLETED = 'COMPLETED',
}

/** How the learner got into the course */
export enum EnrollmentSource {
  /** Bought the course on its own */
  PURCHASE = 'purchase',
  /** Enrolled in a free course */
  FREE = 'free',
  /** Through a programme enrollment (self-paced or cohort) */
  PROGRAMME = 'programme',
}

/** One learner in one course. Holds lesson progress. */
@Schema({ timestamps: true })
export class Enrollment {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Course', required: true })
  courseId: Types.ObjectId;

  @Prop({ type: [{ type: MongooseSchema.Types.ObjectId, ref: 'Lesson' }], default: [] })
  completedLessons: Types.ObjectId[];

  @Prop({ type: String, enum: Object.values(EnrollmentStatus), default: EnrollmentStatus.ACTIVE })
  status: EnrollmentStatus;

  @Prop({ default: Date.now })
  enrolledAt: Date;

  @Prop({ default: 0, min: 0, max: 100 })
  progressPercentage: number;

  /** Older enrollments have no source; they count as purchases. */
  @Prop({ type: String, enum: Object.values(EnrollmentSource), default: EnrollmentSource.PURCHASE })
  source: EnrollmentSource;

  /** Set when access comes through a programme. Access then depends on that programme enrollment. */
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'ProgrammeEnrollment', default: null })
  programmeEnrollmentId?: Types.ObjectId | null;
}

export const EnrollmentSchema = SchemaFactory.createForClass(Enrollment);
EnrollmentSchema.index({ userId: 1, courseId: 1 }, { unique: true });
EnrollmentSchema.index({ courseId: 1 });
