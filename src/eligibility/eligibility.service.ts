import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Course, CourseDocument } from '../courses/course.schema';
import { SkillMasteryService } from '../skill-mastery/skill-mastery.service';
import { SkillsService } from '../skills/skills.service';

export interface EnrollmentEligibility {
    allowed: boolean;
    missingSkills: { _id: string; name: string; category: string }[];
}

export interface CourseWithLockStatus {
    course: CourseDocument;
    locked: boolean;
    missingSkills: { _id: string; name: string; category: string }[];
}

@Injectable()
export class EligibilityService {
    constructor(
        @InjectModel(Course.name) private readonly courseModel: Model<CourseDocument>,
        private readonly skillMasteryService: SkillMasteryService,
        private readonly skillsService: SkillsService,
    ) {}

    /**
     * Check whether a learner can enroll in a specific course.
     * Returns allowed=true if requiredSkills is empty or all are effectively mastered
     * (directly or transitively through impliesSkills).
     */
    async canEnroll(learnerId: string, courseId: string): Promise<EnrollmentEligibility> {
        const course = await this.courseModel
            .findById(courseId)
            .populate('requiredSkills', 'name category')
            .exec();

        if (!course) throw new NotFoundException(`Course ${courseId} not found`);

        const requiredSkills = (course.requiredSkills ?? []) as any[];
        if (!requiredSkills.length) {
            return { allowed: true, missingSkills: [] };
        }

        const directMasteredIds = await this.skillMasteryService.getMasteredSkillIds(learnerId);
        const effectiveMasteredIds = await this.skillsService.getEffectiveSkills(
            Array.from(directMasteredIds),
        );

        const missingSkills = requiredSkills
            .filter((s: any) => !effectiveMasteredIds.has(s._id.toString()))
            .map((s: any) => ({ _id: s._id.toString(), name: s.name, category: s.category }));

        return { allowed: missingSkills.length === 0, missingSkills };
    }

    /**
     * Returns every published course annotated with lock status for the learner,
     * respecting the skill hierarchy implication graph.
     */
    async getAllCoursesWithLockStatus(learnerId: string): Promise<CourseWithLockStatus[]> {
        const courses = await this.courseModel
            .find({ isPublished: true })
            .populate('levelId', 'name')
            .populate('requiredSkills', 'name category')
            .populate('grantedSkills', 'name category')
            .sort({ order: 1 })
            .exec();

        const directMasteredIds = await this.skillMasteryService.getMasteredSkillIds(learnerId);
        const effectiveMasteredIds = await this.skillsService.getEffectiveSkills(
            Array.from(directMasteredIds),
        );

        return courses.map((course) => {
            const requiredSkills = (course.requiredSkills ?? []) as any[];
            const missingSkills = requiredSkills
                .filter((s: any) => !effectiveMasteredIds.has(s._id.toString()))
                .map((s: any) => ({ _id: s._id.toString(), name: s.name, category: s.category }));

            return {
                course,
                locked: missingSkills.length > 0,
                missingSkills,
            };
        });
    }
}
