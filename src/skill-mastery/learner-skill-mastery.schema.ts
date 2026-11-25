import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types, Schema as MongooseSchema } from 'mongoose';

export type LearnerSkillMasteryDocument = HydratedDocument<LearnerSkillMastery>;

export enum MasterySource {
    PLACEMENT_TEST = 'placement_test',
    COURSE_COMPLETION = 'course_completion',
    MANUAL = 'manual',
}

@Schema({ timestamps: true })
export class LearnerSkillMastery {
    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'User', required: true })
    learnerId: Types.ObjectId;

    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Skill', required: true })
    skillId: Types.ObjectId;

    @Prop({
        type: String,
        enum: Object.values(MasterySource),
        required: true,
    })
    source: MasterySource;

    /** Percentage score — only populated for placement_test source */
    @Prop({ min: 0, max: 100 })
    score?: number;

    /** The course that granted this skill — only for course_completion */
    @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Course' })
    sourceCourseId?: Types.ObjectId;

    @Prop({ type: Date, default: Date.now })
    masteredAt: Date;
}

export const LearnerSkillMasterySchema = SchemaFactory.createForClass(LearnerSkillMastery);

// Unique: a learner masters each skill once (upsert replaces)
LearnerSkillMasterySchema.index({ learnerId: 1, skillId: 1 }, { unique: true });
LearnerSkillMasterySchema.index({ learnerId: 1 });
