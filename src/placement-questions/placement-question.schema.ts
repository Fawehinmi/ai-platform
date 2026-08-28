import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types, Schema as MongooseSchema } from 'mongoose';

export type PlacementQuestionDocument = HydratedDocument<PlacementQuestion>;

export enum QuestionType {
    MULTIPLE_CHOICE = 'multiple_choice',
    FILL_IN_THE_GAP = 'fill_in_the_gap',
}

export enum GradingStrategy {
    EXACT = 'exact',
    FUZZY = 'fuzzy',
    AI = 'ai',
}

@Schema({ _id: false })
export class QuestionOption {
    @Prop({ required: true })
    id: string;

    @Prop({ required: true })
    text: string;

    @Prop({ default: false })
    isCorrect: boolean;
}

export const QuestionOptionSchema = SchemaFactory.createForClass(QuestionOption);

@Schema({ timestamps: true })
export class PlacementQuestion {
    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'LearnerLevel' })
    levelId?: Types.ObjectId;

    /** Skill this question belongs to — used by the skill-based placement quiz */
    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Skill' })
    skillId?: Types.ObjectId;

    @Prop({ required: true })
    questionText: string;

    @Prop({
        type: String,
        enum: Object.values(QuestionType),
        required: true,
    })
    questionType: QuestionType;

    @Prop({ type: [QuestionOptionSchema], default: [] })
    options: QuestionOption[];

    @Prop()
    correctAnswer?: string;

    @Prop({
        type: String,
        enum: Object.values(GradingStrategy),
        default: GradingStrategy.EXACT,
    })
    gradingStrategy: GradingStrategy;

    @Prop()
    explanation?: string;

    @Prop({ min: 1, max: 5, default: 3 })
    difficultyEstimate: number;

    @Prop({ default: false })
    isActive: boolean;
}

export const PlacementQuestionSchema = SchemaFactory.createForClass(PlacementQuestion);
PlacementQuestionSchema.index({ levelId: 1, isActive: 1 });
PlacementQuestionSchema.index({ skillId: 1, isActive: 1 });
