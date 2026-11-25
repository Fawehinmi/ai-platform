import {
    Body,
    Controller,
    Get,
    HttpCode,
    HttpStatus,
    Param,
    Post,
    Request,
    UseGuards,
} from '@nestjs/common';
import { AssessmentsService } from './assessments.service';
import { SubmitQuizDto } from './assessments.dto';
import { AuthGuard } from '../auth/auth.guard';

@UseGuards(AuthGuard)
@Controller('student/quizzes')
export class StudentQuizzesController {
    constructor(private readonly assessmentsService: AssessmentsService) {}

    // GET /student/quizzes/:assessmentId
    @Get(':assessmentId')
    @HttpCode(HttpStatus.OK)
    getQuiz(@Param('assessmentId') assessmentId: string) {
        return this.assessmentsService.getStudentQuiz(assessmentId);
    }

    // POST /student/quizzes/:assessmentId/submit
    @Post(':assessmentId/submit')
    @HttpCode(HttpStatus.OK)
    submitQuiz(
        @Param('assessmentId') assessmentId: string,
        @Request() req: any,
        @Body() body: SubmitQuizDto,
    ) {
        return this.assessmentsService.submitQuiz(assessmentId, req.user.sub, body.answers);
    }

    // GET /student/quizzes/:assessmentId/attempts
    @Get(':assessmentId/attempts')
    @HttpCode(HttpStatus.OK)
    getAttempts(
        @Param('assessmentId') assessmentId: string,
        @Request() req: any,
    ) {
        return this.assessmentsService.getStudentAttempts(assessmentId, req.user.sub);
    }
}
