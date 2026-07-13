import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema } from 'mongoose';

export type AssessmentDocument = HydratedDocument<Assessment>;

export enum AssessmentType {
    QUIZ = 'quiz',
    ASSIGNMENT = 'assignment',
}

@Schema({ timestamps: true })
export class Assessment {
    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Lesson', required: true })
    lessonId: MongooseSchema.Types.ObjectId;

    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Course', required: true })
    courseId: MongooseSchema.Types.ObjectId;

    @Prop({
        type: String,
        enum: Object.values(AssessmentType),
        required: true,
    })
    type: AssessmentType;

    @Prop({ required: true, trim: true })
    title: string;

    @Prop({ trim: true })
    instructions?: string;

    @Prop({ type: [MongooseSchema.Types.ObjectId], ref: 'PlacementQuestion', default: [] })
    questions: MongooseSchema.Types.ObjectId[];

    @Prop({ default: 70 })
    passMark: number;

    @Prop({ default: false })
    isRequired: boolean;

    @Prop()
    dueInDays?: number; // assignments only
}

export const AssessmentSchema = SchemaFactory.createForClass(Assessment);
AssessmentSchema.index({ lessonId: 1 });
AssessmentSchema.index({ courseId: 1 });
