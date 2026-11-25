import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { SubmitQuizDto } from './assessments.dto';
import { AssessmentsService } from './assessments.service';

@UseGuards(AuthGuard)
@Controller('student/quizzes')
export class StudentQuizzesController {
  constructor(private readonly assessmentsService: AssessmentsService) {}

  @Get(':assessmentId')
  @HttpCode(HttpStatus.OK)
  getQuiz(@Param('assessmentId') assessmentId: string, @Req() req: any) {
    return this.assessmentsService.getStudentQuiz(assessmentId, req.user.sub, req.user.role);
  }

  @Post(':assessmentId/submit')
  @HttpCode(HttpStatus.OK)
  submitQuiz(@Param('assessmentId') assessmentId: string, @Req() req: any, @Body() body: SubmitQuizDto) {
    return this.assessmentsService.submitQuiz(assessmentId, req.user.sub, body.answers, req.user.role);
  }

  @Get(':assessmentId/attempts')
  @HttpCode(HttpStatus.OK)
  getAttempts(@Param('assessmentId') assessmentId: string, @Req() req: any) {
    return this.assessmentsService.getStudentAttempts(assessmentId, req.user.sub);
  }
}
