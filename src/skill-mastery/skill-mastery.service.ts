import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
    LearnerSkillMastery,
    LearnerSkillMasteryDocument,
    MasterySource,
} from './learner-skill-mastery.schema';

export interface GrantSkillOptions {
    source: MasterySource;
    score?: number;
    sourceCourseId?: string;
}

@Injectable()
export class SkillMasteryService {
    private readonly logger = new Logger(SkillMasteryService.name);

    constructor(
        @InjectModel(LearnerSkillMastery.name)
        private readonly masteryModel: Model<LearnerSkillMasteryDocument>,
    ) {}

    /** Returns the Set of skillId strings the learner has mastered. */
    async getMasteredSkillIds(learnerId: string): Promise<Set<string>> {
        const records = await this.masteryModel
            .find({ learnerId: new Types.ObjectId(learnerId) as any })
            .select('skillId')
            .lean()
            .exec();
        return new Set(records.map((r) => r.skillId.toString()));
    }

    /** Idempotent upsert — grants (or refreshes) a mastery record. */
    async grantSkill(
        learnerId: string,
        skillId: string,
        opts: GrantSkillOptions,
    ): Promise<LearnerSkillMasteryDocument> {
        const update: Record<string, any> = {
            source: opts.source,
            masteredAt: new Date(),
        };
        if (opts.score !== undefined) update.score = opts.score;
        if (opts.sourceCourseId) update.sourceCourseId = new Types.ObjectId(opts.sourceCourseId);

        return this.masteryModel.findOneAndUpdate(
            {
                learnerId: new Types.ObjectId(learnerId) as any,
                skillId: new Types.ObjectId(skillId) as any,
            },
            { $set: update },
            { upsert: true, new: true },
        ) as any;
    }

    /** Called when a course is completed — auto-grants all grantedSkills. */
    async grantSkillsOnCourseCompletion(
        learnerId: string,
        courseId: string,
        grantedSkillIds: string[],
    ): Promise<void> {
        if (!grantedSkillIds.length) return;
        this.logger.log(
            `Granting ${grantedSkillIds.length} skill(s) to learner ${learnerId} on completion of course ${courseId}`,
        );
        await Promise.all(
            grantedSkillIds.map((skillId) =>
                this.grantSkill(learnerId, skillId, {
                    source: MasterySource.COURSE_COMPLETION,
                    sourceCourseId: courseId,
                }),
            ),
        );
    }

    /** Full mastery list for a learner, populated with skill details. */
    getMasteryForLearner(learnerId: string): Promise<LearnerSkillMasteryDocument[]> {
        return this.masteryModel
            .find({ learnerId: new Types.ObjectId(learnerId) as any })
            .populate('skillId', 'name category')
            .sort({ masteredAt: -1 })
            .exec();
    }

    /** Revoke a mastery record — admin use only. */
    async revokeSkill(learnerId: string, skillId: string): Promise<void> {
        await this.masteryModel.findOneAndDelete({
            learnerId: new Types.ObjectId(learnerId) as any,
            skillId: new Types.ObjectId(skillId) as any,
        }).exec();
    }
}
