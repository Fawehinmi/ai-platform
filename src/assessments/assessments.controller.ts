import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { CourseAccessService } from '../access/course-access.service';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { QuestionIdsDto } from '../common/common.dto';
import { UserRole } from '../users/roles';
import { CreateAssessmentDto, CreateQuizQuestionDto, UpdateAssessmentDto } from './assessments.dto';
import { AssessmentsService } from './assessments.service';

@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR)
@Controller('admin')
export class AssessmentsController {
  constructor(
    private readonly assessmentsService: AssessmentsService,
    private readonly access: CourseAccessService,
  ) {}

  @Get('lessons/:lessonId/assessment')
  async findByLesson(@Req() req: AuthRequest, @Param('lessonId') lessonId: string) {
    await this.access.assertLesson(req.user, lessonId);
    return this.assessmentsService.findByLesson(lessonId);
  }

  /** The course comes from the lesson, not from the request body. */
  @Post('lessons/:lessonId/assessment')
  @HttpCode(HttpStatus.CREATED)
  async create(@Req() req: AuthRequest, @Param('lessonId') lessonId: string, @Body() dto: CreateAssessmentDto) {
    const courseId = await this.access.assertLesson(req.user, lessonId);
    return this.assessmentsService.create(lessonId, courseId, dto);
  }

  @Get('assessments/:assessmentId')
  async findOne(@Req() req: AuthRequest, @Param('assessmentId') assessmentId: string) {
    await this.access.assertAssessment(req.user, assessmentId);
    return this.assessmentsService.findOne(assessmentId);
  }

  @Patch('assessments/:assessmentId')
  async update(@Req() req: AuthRequest, @Param('assessmentId') assessmentId: string, @Body() dto: UpdateAssessmentDto) {
    await this.access.assertAssessment(req.user, assessmentId);
    return this.assessmentsService.update(assessmentId, dto);
  }

  @Delete('assessments/:assessmentId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Req() req: AuthRequest, @Param('assessmentId') assessmentId: string) {
    await this.access.assertAssessment(req.user, assessmentId);
    await this.assessmentsService.remove(assessmentId);
  }

  @Post('assessments/:assessmentId/questions/add')
  async addQuestions(@Req() req: AuthRequest, @Param('assessmentId') assessmentId: string, @Body() dto: QuestionIdsDto) {
    await this.access.assertAssessment(req.user, assessmentId);
    return this.assessmentsService.addQuestions(assessmentId, dto.questionIds);
  }

  @Post('assessments/:assessmentId/questions')
  @HttpCode(HttpStatus.CREATED)
  async createQuestion(@Req() req: AuthRequest, @Param('assessmentId') assessmentId: string, @Body() dto: CreateQuizQuestionDto) {
    await this.access.assertAssessment(req.user, assessmentId);
    return this.assessmentsService.createQuestion(assessmentId, dto);
  }

  @Delete('assessments/:assessmentId/questions/:questionId')
  async removeQuestion(
    @Req() req: AuthRequest,
    @Param('assessmentId') assessmentId: string,
    @Param('questionId') questionId: string,
  ) {
    await this.access.assertAssessment(req.user, assessmentId);
    return this.assessmentsService.removeQuestion(assessmentId, questionId);
  }
}
