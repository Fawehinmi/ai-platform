import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types, Schema as MongooseSchema } from 'mongoose';
import { User } from '../users/users.schema';
import { Course } from '../courses/course.schema';
import { Lesson } from '../lessons/lesson.schema';

export type EnrollmentDocument = HydratedDocument<Enrollment>;

export enum EnrollmentStatus {
    ACTIVE = 'ACTIVE',
    COMPLETED = 'COMPLETED',
}

@Schema({ timestamps: true })
export class Enrollment {
    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
    userId: Types.ObjectId;

    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Course', required: true })
    courseId: Types.ObjectId;

    @Prop({ type: [{ type: MongooseSchema.Types.ObjectId, ref: 'Lesson' }], default: [] })
    completedLessons: Types.ObjectId[];

    @Prop({
        type: String,
        enum: Object.values(EnrollmentStatus),
        default: EnrollmentStatus.ACTIVE,
    })
    status: EnrollmentStatus;

    @Prop({ type: Date, default: Date.now })
    enrolledAt: Date;
    
    @Prop({ type: Number, default: 0 })
    progressPercentage: number;
}

export const EnrollmentSchema = SchemaFactory.createForClass(Enrollment);
EnrollmentSchema.index({ userId: 1, courseId: 1 }, { unique: true });
