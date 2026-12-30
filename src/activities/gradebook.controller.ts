import { Controller, Get, Param, Query, Req, UseGuards } from '@nestjs/common';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { LearnerGuard } from '../auth/learner.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { UserRole } from '../users/roles';
import { GradebookService } from './gradebook.service';

/** Staff: a course's gradebook, optionally for one cohort */
@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR)
@Controller('admin/gradebook')
export class AdminGradebookController {
  constructor(private readonly gradebook: GradebookService) {}

  @Get('courses/:courseId')
  forCourse(@Req() req: AuthRequest, @Param('courseId') courseId: string, @Query('cohortId') cohortId?: string) {
    return this.gradebook.forCourse(req.user, courseId, cohortId && /^[a-f0-9]{24}$/i.test(cohortId) ? cohortId : undefined);
  }
}

/** Learners: their own grades */
@UseGuards(AuthGuard, LearnerGuard)
@Controller('grades')
export class LearnerGradesController {
  constructor(private readonly gradebook: GradebookService) {}

  @Get()
  myCourses(@Req() req: AuthRequest) {
    return this.gradebook.myCourses(req.user.sub);
  }

  @Get('courses/:courseId')
  myCourse(@Req() req: AuthRequest, @Param('courseId') courseId: string) {
    return this.gradebook.myCourse(req.user.sub, courseId);
  }
}
