import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { LearnerGuard } from '../auth/learner.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { UserRole } from '../users/roles';
import { GradeSubmissionDto, GradingQueueQueryDto, ReturnSubmissionDto, SignSubmissionUploadDto, SubmitWorkDto } from './submissions.dto';
import { SubmissionsService } from './submissions.service';

/** Learners: hand in work */
@UseGuards(AuthGuard, LearnerGuard)
@Controller('submissions')
export class LearnerSubmissionsController {
  constructor(private readonly submissions: SubmissionsService) {}

  @Get('activities/:activityId')
  mine(@Req() req: AuthRequest, @Param('activityId') activityId: string) {
    return this.submissions.mine(req.user.sub, req.user.roles, activityId);
  }

  @Post('activities/:activityId/upload-sign')
  @HttpCode(HttpStatus.OK)
  sign(@Req() req: AuthRequest, @Param('activityId') activityId: string, @Body() dto: SignSubmissionUploadDto) {
    return this.submissions.signUpload(req.user.sub, req.user.roles, activityId, dto.fileName);
  }

  @Put('activities/:activityId')
  submit(@Req() req: AuthRequest, @Param('activityId') activityId: string, @Body() dto: SubmitWorkDto) {
    return this.submissions.submit(req.user.sub, req.user.roles, activityId, dto);
  }
}

/** Staff: the marking queue */
@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR)
@Controller('admin/grading')
export class AdminGradingController {
  constructor(private readonly submissions: SubmissionsService) {}

  @Get('queue')
  queue(@Req() req: AuthRequest, @Query() query: GradingQueueQueryDto) {
    return this.submissions.queue(req.user, query);
  }

  @Get('activities/:activityId/submissions')
  listForActivity(@Req() req: AuthRequest, @Param('activityId') activityId: string) {
    return this.submissions.listForActivity(req.user, activityId);
  }

  /** Releases every held grade for the activity, test attempts and submissions alike */
  @Post('activities/:activityId/release')
  @HttpCode(HttpStatus.OK)
  release(@Req() req: AuthRequest, @Param('activityId') activityId: string) {
    return this.submissions.releaseAll(req.user, activityId);
  }
}

/** Staff: one submission */
@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR)
@Controller('admin/submissions')
export class AdminSubmissionsController {
  constructor(private readonly submissions: SubmissionsService) {}

  @Get(':id')
  findOne(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.submissions.getForStaff(req.user, id);
  }

  @Put(':id/grade')
  grade(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: GradeSubmissionDto) {
    return this.submissions.grade(req.user, id, dto);
  }

  @Post(':id/return')
  @HttpCode(HttpStatus.OK)
  returnForChanges(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: ReturnSubmissionDto) {
    return this.submissions.returnForChanges(req.user, id, dto.note);
  }
}
