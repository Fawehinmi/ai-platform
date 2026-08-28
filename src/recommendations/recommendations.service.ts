import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Course, CourseDocument } from '../courses/course.schema';
import { SkillMasteryService } from '../skill-mastery/skill-mastery.service';
import { SkillsService } from '../skills/skills.service';

export interface RecommendedCourse {
    course: {
        _id: string;
        title: string;
        description?: string;
        thumbnail?: string;
        levelId: any;
    };
    /** Skills from this course's grantedSkills (and implied skills) that the learner needs */
    unlocksSkills: { _id: string; name: string; category: string }[];
    /** Skills still missing even after completing this course */
    remainingAfter: { _id: string; name: string; category: string }[];
}

export interface PrerequisiteChainResult {
    targetCourse: { _id: string; title: string };
    /** Ordered list of courses to complete, starting from the most foundational */
    chain: RecommendedCourse[];
    alreadyEligible: boolean;
}

@Injectable()
export class RecommendationsService {
    constructor(
        @InjectModel(Course.name) private readonly courseModel: Model<CourseDocument>,
        private readonly skillMasteryService: SkillMasteryService,
        private readonly skillsService: SkillsService,
    ) {}

    /**
     * Build a graph mapping: skillId → courses that grant or imply that skill.
     * Only considers published courses.
     */
    private async buildGrantMap(): Promise<{
        grantMap: Map<string, CourseDocument[]>;
        allSkillsMap: Map<string, { _id: string; name: string; category: string }>;
    }> {
        const courses = await this.courseModel
            .find({ isPublished: true })
            .populate('requiredSkills', 'name category')
            .populate('grantedSkills', 'name category')
            .exec();

        const allSkills = await this.skillsService.findAll();
        const allSkillsMap = new Map<string, { _id: string; name: string; category: string }>();
        allSkills.forEach((s) => {
            allSkillsMap.set(s._id.toString(), {
                _id: s._id.toString(),
                name: s.name,
                category: s.category,
            });
        });

        const grantMap = new Map<string, CourseDocument[]>();

        for (const course of courses) {
            const grantedDirect = (course.grantedSkills ?? []) as any[];
            const grantedDirectIds = grantedDirect.map((s) => s._id.toString());
            const effectiveGrantedIds = await this.skillsService.getEffectiveSkills(grantedDirectIds);

            for (const skillId of effectiveGrantedIds) {
                if (!grantMap.has(skillId)) grantMap.set(skillId, []);
                grantMap.get(skillId)!.push(course);
            }
        }

        return { grantMap, allSkillsMap };
    }

    /**
     * Returns the prerequisite chain for a learner to reach a target course,
     * taking into account the skill implication hierarchy.
     */
    async getPrerequisiteChain(
        learnerId: string,
        courseId: string,
    ): Promise<PrerequisiteChainResult> {
        const targetCourse = await this.courseModel
            .findById(courseId)
            .populate('requiredSkills', 'name category')
            .populate('grantedSkills', 'name category')
            .exec();

        if (!targetCourse) throw new NotFoundException(`Course ${courseId} not found`);

        const directMasteredIds = await this.skillMasteryService.getMasteredSkillIds(learnerId);
        const effectiveLearnerMastered = await this.skillsService.getEffectiveSkills(
            Array.from(directMasteredIds),
        );

        const { grantMap, allSkillsMap } = await this.buildGrantMap();

        const requiredSkills = (targetCourse.requiredSkills ?? []) as any[];
        const missingSkills = requiredSkills.filter(
            (s: any) => !effectiveLearnerMastered.has(s._id.toString()),
        );

        if (!missingSkills.length) {
            return {
                targetCourse: {
                    _id: (targetCourse._id as any).toString(),
                    title: targetCourse.title,
                },
                chain: [],
                alreadyEligible: true,
            };
        }

        // BFS to resolve the full chain
        const visitedCourseIds = new Set<string>([courseId]);
        const chainMap = new Map<string, RecommendedCourse>();

        const resolveChain = async (skillsToResolve: any[], simMastered: Set<string>) => {
            for (const skill of skillsToResolve) {
                const skillId = skill._id.toString();
                if (simMastered.has(skillId)) continue;

                const grantingCourses = grantMap.get(skillId) ?? [];
                const grantingCourse = grantingCourses[0];
                if (!grantingCourse) continue;

                const grantingCourseId = (grantingCourse._id as any).toString();
                if (visitedCourseIds.has(grantingCourseId)) continue;
                visitedCourseIds.add(grantingCourseId);

                const grantedDirect = (grantingCourse.grantedSkills ?? []) as any[];
                const grantedEffectiveIds = await this.skillsService.getEffectiveSkills(
                    grantedDirect.map((s: any) => s._id.toString()),
                );

                const requiredByThis = (grantingCourse.requiredSkills ?? []) as any[];

                // Skills this course unlocks that the learner still needs
                const unlocksSkills = Array.from(grantedEffectiveIds)
                    .filter((sId) => !simMastered.has(sId) && allSkillsMap.has(sId))
                    .map((sId) => allSkillsMap.get(sId)!);

                // Simulate mastery after completing this course
                const nextMastered = new Set(simMastered);
                grantedEffectiveIds.forEach((sId) => nextMastered.add(sId));

                // Still missing after this course?
                const remainingAfter = missingSkills
                    .filter((s: any) => !nextMastered.has(s._id.toString()))
                    .map((s: any) => ({ _id: s._id.toString(), name: s.name, category: s.category }));

                chainMap.set(grantingCourseId, {
                    course: {
                        _id: grantingCourseId,
                        title: grantingCourse.title,
                        description: grantingCourse.description,
                        thumbnail: grantingCourse.thumbnail,
                        levelId: grantingCourse.levelId,
                    },
                    unlocksSkills,
                    remainingAfter,
                });

                // Recurse into prerequisites of the granting course
                const missingForGranting = requiredByThis.filter(
                    (s: any) => !simMastered.has(s._id.toString()),
                );
                if (missingForGranting.length) {
                    await resolveChain(missingForGranting, simMastered);
                }
            }
        };

        await resolveChain(missingSkills, new Set(effectiveLearnerMastered));

        const chain = Array.from(chainMap.values());

        return {
            targetCourse: {
                _id: (targetCourse._id as any).toString(),
                title: targetCourse.title,
            },
            chain,
            alreadyEligible: false,
        };
    }
}
