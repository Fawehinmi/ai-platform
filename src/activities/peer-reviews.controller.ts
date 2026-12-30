import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Put, Req, UseGuards } from '@nestjs/common';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { LearnerGuard } from '../auth/learner.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { UserRole } from '../users/roles';
import { CompletePeerReviewDto } from './peer-reviews.dto';
import { PeerReviewsService } from './peer-reviews.service';

/** Learners: review classmates' projects */
@UseGuards(AuthGuard, LearnerGuard)
@Controller('peer-reviews')
export class LearnerPeerReviewsController {
  constructor(private readonly reviews: PeerReviewsService) {}

  @Get('activities/:activityId')
  overview(@Req() req: AuthRequest, @Param('activityId') activityId: string) {
    return this.reviews.overview(req.user.sub, activityId);
  }

  @Post('activities/:activityId/request')
  @HttpCode(HttpStatus.OK)
  request(@Req() req: AuthRequest, @Param('activityId') activityId: string) {
    return this.reviews.requestTask(req.user.sub, activityId);
  }

  @Get('tasks/:taskId')
  getTask(@Req() req: AuthRequest, @Param('taskId') taskId: string) {
    return this.reviews.getTask(req.user.sub, taskId);
  }

  @Put('tasks/:taskId')
  complete(@Req() req: AuthRequest, @Param('taskId') taskId: string, @Body() dto: CompletePeerReviewDto) {
    return this.reviews.completeTask(req.user.sub, taskId, dto);
  }
}

/** Staff: read the peer reviews of a submission */
@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR)
@Controller('admin/peer-reviews')
export class AdminPeerReviewsController {
  constructor(private readonly reviews: PeerReviewsService) {}

  @Get('submissions/:submissionId')
  forSubmission(@Req() req: AuthRequest, @Param('submissionId') submissionId: string) {
    return this.reviews.forSubmission(req.user, submissionId);
  }
}
