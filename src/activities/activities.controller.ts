import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { LearnerGuard } from '../auth/learner.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { UserRole } from '../users/roles';
import {
  ActivityListQueryDto,
  CourseGradingDto,
  CreateActivityDto,
  QuestionDto,
  ReorderIdsDto,
  RubricDto,
  UpdateActivityDto,
} from './activities.dto';
import { ActivitiesService } from './activities.service';
import { MarkAttemptDto, SaveAnswersDto, SubmitAttemptDto } from './attempts.dto';
import { AttemptsService } from './attempts.service';

/** Staff: build activities and mark attempts */
@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR)
@Controller('admin/activities')
export class AdminActivitiesController {
  constructor(
    private readonly activities: ActivitiesService,
    private readonly attempts: AttemptsService,
  ) {}

  @Get()
  list(@Req() req: AuthRequest, @Query() query: ActivityListQueryDto) {
    return this.activities.listForStaff(req.user, query.courseId);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@Req() req: AuthRequest, @Body() dto: CreateActivityDto) {
    return this.activities.create(req.user, dto);
  }

  @Patch('sections/:sectionId/reorder')
  @HttpCode(HttpStatus.NO_CONTENT)
  reorder(@Req() req: AuthRequest, @Param('sectionId') sectionId: string, @Body() dto: ReorderIdsDto) {
    return this.activities.reorder(req.user, sectionId, dto.ids);
  }

  @Get('courses/:courseId/grading')
  getGrading(@Req() req: AuthRequest, @Param('courseId') courseId: string) {
    return this.activities.getCourseGrading(req.user, courseId);
  }

  @Put('courses/:courseId/grading')
  updateGrading(@Req() req: AuthRequest, @Param('courseId') courseId: string, @Body() dto: CourseGradingDto) {
    return this.activities.updateCourseGrading(req.user, courseId, dto);
  }

  @Delete('courses/:courseId/grading')
  resetGrading(@Req() req: AuthRequest, @Param('courseId') courseId: string) {
    return this.activities.resetCourseGrading(req.user, courseId);
  }

  @Get(':id')
  async findOne(@Req() req: AuthRequest, @Param('id') id: string) {
    return (await this.activities.findOneForStaff(req.user, id)).toObject();
  }

  @Patch(':id')
  update(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: UpdateActivityDto) {
    return this.activities.update(req.user, id, dto);
  }

  @Patch(':id/publish')
  togglePublish(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.activities.togglePublish(req.user, id);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.activities.remove(req.user, id);
  }

  @Post(':id/questions')
  @HttpCode(HttpStatus.CREATED)
  addQuestion(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: QuestionDto) {
    return this.activities.addQuestion(req.user, id, dto);
  }

  @Patch(':id/questions/reorder')
  reorderQuestions(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: ReorderIdsDto) {
    return this.activities.reorderQuestions(req.user, id, dto.ids);
  }

  @Put(':id/questions/:questionId')
  updateQuestion(@Req() req: AuthRequest, @Param('id') id: string, @Param('questionId') questionId: string, @Body() dto: QuestionDto) {
    return this.activities.updateQuestion(req.user, id, questionId, dto);
  }

  @Delete(':id/questions/:questionId')
  removeQuestion(@Req() req: AuthRequest, @Param('id') id: string, @Param('questionId') questionId: string) {
    return this.activities.removeQuestion(req.user, id, questionId);
  }

  @Put(':id/rubric')
  setRubric(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: RubricDto) {
    return this.activities.setRubric(req.user, id, dto);
  }

  /** Attempts handed in. ?needsMarking=true for only those waiting for staff. */
  @Get(':id/attempts')
  listAttempts(@Req() req: AuthRequest, @Param('id') id: string, @Query('needsMarking') needsMarking?: string) {
    return this.attempts.listForStaff(req.user, id, needsMarking === 'true');
  }

  /** Shows held grades to learners */
  @Post(':id/release')
  @HttpCode(HttpStatus.OK)
  release(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.attempts.release(req.user, id);
  }
}

/** Staff: one attempt */
@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR)
@Controller('admin/activity-attempts')
export class AdminAttemptsController {
  constructor(private readonly attempts: AttemptsService) {}

  @Get(':attemptId')
  findOne(@Req() req: AuthRequest, @Param('attemptId') attemptId: string) {
    return this.attempts.getForStaff(req.user, attemptId);
  }

  @Put(':attemptId/marks')
  mark(@Req() req: AuthRequest, @Param('attemptId') attemptId: string, @Body() dto: MarkAttemptDto) {
    return this.attempts.mark(req.user, attemptId, dto);
  }
}

/** Learners: a course's activities, and taking them */
@UseGuards(AuthGuard)
@Controller('activities')
export class LearnerActivitiesController {
  constructor(
    private readonly activities: ActivitiesService,
    private readonly attempts: AttemptsService,
  ) {}

  @Get('courses/:courseId')
  list(@Req() req: AuthRequest, @Param('courseId') courseId: string) {
    return this.activities.listForLearner(req.user.sub, req.user.roles, courseId);
  }

  @Get(':id')
  @UseGuards(LearnerGuard)
  detail(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.attempts.detail(req.user.sub, req.user.roles, id);
  }

  @Post(':id/attempts')
  @UseGuards(LearnerGuard)
  @HttpCode(HttpStatus.OK)
  start(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.attempts.start(req.user.sub, req.user.roles, id);
  }
}

@UseGuards(AuthGuard, LearnerGuard)
@Controller('activity-attempts')
export class LearnerAttemptsController {
  constructor(private readonly attempts: AttemptsService) {}

  @Get(':attemptId')
  findOne(@Req() req: AuthRequest, @Param('attemptId') attemptId: string) {
    return this.attempts.getAttempt(req.user.sub, req.user.roles, attemptId);
  }

  /** Saves progress. Called every few seconds while answering. */
  @Put(':attemptId/answers')
  save(@Req() req: AuthRequest, @Param('attemptId') attemptId: string, @Body() dto: SaveAnswersDto) {
    return this.attempts.saveAnswers(req.user.sub, req.user.roles, attemptId, dto.answers);
  }

  @Post(':attemptId/submit')
  @HttpCode(HttpStatus.OK)
  submit(@Req() req: AuthRequest, @Param('attemptId') attemptId: string, @Body() dto: SubmitAttemptDto) {
    return this.attempts.submit(req.user.sub, req.user.roles, attemptId, dto.answers);
  }
}
