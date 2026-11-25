import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types, Schema as MongooseSchema } from 'mongoose';

export type QuizAttemptDocument = HydratedDocument<QuizAttempt>;

@Schema({ _id: false })
export class QuizAttemptAnswer {
    @Prop({ required: true })
    questionId: string;

    @Prop({ default: false })
    correct: boolean;

    @Prop({ default: '' })
    yourAnswer: string;

    @Prop({ default: '' })
    correctAnswer: string;

    @Prop()
    explanation?: string;
}

export const QuizAttemptAnswerSchema = SchemaFactory.createForClass(QuizAttemptAnswer);

@Schema({ timestamps: true })
export class QuizAttempt {
    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
    userId: Types.ObjectId;

    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Assessment', required: true })
    assessmentId: Types.ObjectId;

    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Course' })
    courseId?: Types.ObjectId;

    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Lesson' })
    lessonId?: Types.ObjectId;

    @Prop({ required: true })
    score: number;

    @Prop({ required: true })
    total: number;

    @Prop({ required: true })
    percentage: number;

    @Prop({ required: true, default: false })
    passed: boolean;

    @Prop({ type: [QuizAttemptAnswerSchema], default: [] })
    answers: QuizAttemptAnswer[];

    @Prop({ type: Date, default: Date.now })
    submittedAt: Date;
}

export const QuizAttemptSchema = SchemaFactory.createForClass(QuizAttempt);
QuizAttemptSchema.index({ assessmentId: 1, userId: 1, createdAt: -1 });
QuizAttemptSchema.index({ userId: 1, passed: 1 });
