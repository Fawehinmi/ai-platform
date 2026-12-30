import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Req, UseGuards } from '@nestjs/common';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { LearnerGuard } from '../auth/learner.guard';
import { SubmitQuizDto } from './assessments.dto';
import { AssessmentsService } from './assessments.service';

@UseGuards(AuthGuard, LearnerGuard)
@Controller('student/quizzes')
export class StudentQuizzesController {
  constructor(private readonly assessmentsService: AssessmentsService) {}

  @Get(':assessmentId')
  @HttpCode(HttpStatus.OK)
  getQuiz(@Param('assessmentId') assessmentId: string, @Req() req: AuthRequest) {
    return this.assessmentsService.getStudentQuiz(assessmentId, req.user.sub, req.user.roles);
  }

  @Post(':assessmentId/submit')
  @HttpCode(HttpStatus.OK)
  submitQuiz(@Param('assessmentId') assessmentId: string, @Req() req: AuthRequest, @Body() body: SubmitQuizDto) {
    return this.assessmentsService.submitQuiz(assessmentId, req.user.sub, body.answers, req.user.roles);
  }

  @Get(':assessmentId/attempts')
  @HttpCode(HttpStatus.OK)
  getAttempts(@Param('assessmentId') assessmentId: string, @Req() req: AuthRequest) {
    return this.assessmentsService.getStudentAttempts(assessmentId, req.user.sub);
  }
}
