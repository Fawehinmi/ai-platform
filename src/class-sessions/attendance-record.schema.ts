import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type AttendanceRecordDocument = HydratedDocument<AttendanceRecord>;

export enum AttendanceStatus {
  PRESENT = 'present',
  LATE = 'late',
  ABSENT = 'absent',
  EXCUSED = 'excused',
}

export enum AttendanceMethod {
  /** Marked by staff on the register */
  REGISTER = 'register',
  /** The learner entered the class code */
  CHECK_IN = 'check_in',
}

/** One learner at one class */
@Schema({ timestamps: true })
export class AttendanceRecord {
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'ClassSession', required: true })
  sessionId: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Cohort', required: true })
  cohortId: Types.ObjectId;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
  userId: Types.ObjectId;

  @Prop({ type: String, enum: Object.values(AttendanceStatus), required: true })
  status: AttendanceStatus;

  @Prop({ type: String, enum: Object.values(AttendanceMethod), default: AttendanceMethod.REGISTER })
  method: AttendanceMethod;

  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', default: null })
  markedBy?: Types.ObjectId | null;

  @Prop({ default: '' })
  note: string;

  @Prop()
  checkedInAt?: Date;
}

export const AttendanceRecordSchema = SchemaFactory.createForClass(AttendanceRecord);
AttendanceRecordSchema.index({ sessionId: 1, userId: 1 }, { unique: true });
AttendanceRecordSchema.index({ cohortId: 1, userId: 1 });
