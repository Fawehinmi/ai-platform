import { Controller, Get, HttpCode, HttpStatus, Param, Req, UseGuards } from '@nestjs/common';
import { RecommendationsService } from './recommendations.service';
import { EligibilityService } from '../eligibility/eligibility.service';
import { AuthGuard } from '../auth/auth.guard';
import { LearnerGuard } from '../auth/learner.guard';

@UseGuards(AuthGuard, LearnerGuard)
@Controller('learner/courses')
export class RecommendationsController {
    constructor(
        private readonly recommendationsService: RecommendationsService,
        private readonly eligibilityService: EligibilityService,
    ) {}

    /**
     * GET /learner/courses
     * Returns all published courses annotated with lock status and missing skills for the authenticated learner.
     */
    @Get()
    @HttpCode(HttpStatus.OK)
    getAllCoursesWithLockStatus(@Req() req: any) {
        return this.eligibilityService.getAllCoursesWithLockStatus(req.user.sub);
    }

    /**
     * GET /learner/courses/:courseId/eligibility
     * Checks if learner can enroll and returns missing required skills if any.
     */
    @Get(':courseId/eligibility')
    @HttpCode(HttpStatus.OK)
    checkEligibility(@Req() req: any, @Param('courseId') courseId: string) {
        return this.eligibilityService.canEnroll(req.user.sub, courseId);
    }

    /**
     * GET /learner/courses/:courseId/prerequisites
     * Returns the full ordered prerequisite chain a learner needs to reach a locked course.
     */
    @Get(':courseId/prerequisites')
    @HttpCode(HttpStatus.OK)
    getPrerequisites(@Req() req: any, @Param('courseId') courseId: string) {
        return this.recommendationsService.getPrerequisiteChain(req.user.sub, courseId);
    }
}

