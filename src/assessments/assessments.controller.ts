import {
    Body,
    Controller,
    Delete,
    Get,
    HttpCode,
    HttpStatus,
    Param,
    Patch,
    Post,
    UseGuards,
    NotFoundException,
} from '@nestjs/common';
import { AssessmentsService } from './assessments.service';
import {
    CreateAssessmentDto,
    UpdateAssessmentDto,
    AddQuestionsDto,
    CreateQuizQuestionDto,
} from './assessments.dto';
import { AuthGuard } from 'src/auth/auth.guard';
import { RolesGuard } from 'src/auth/roles.guard';
import { Roles } from 'src/auth/roles.decorator';
import { UserRole } from 'src/users/users.schema';

@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('admin')
export class AssessmentsController {
    constructor(private readonly assessmentsService: AssessmentsService) {}

    // POST /admin/lessons/:lessonId/assessment
    @Post('lessons/:lessonId/assessment')
    @HttpCode(HttpStatus.CREATED)
    create(
        @Param('lessonId') lessonId: string,
        @Body() body: CreateAssessmentDto & { courseId: string },
    ) {
        const { courseId, ...dto } = body;
        return this.assessmentsService.create(lessonId, courseId, dto);
    }

    // GET /admin/lessons/:lessonId/assessment
    @Get('lessons/:lessonId/assessment')
    @HttpCode(HttpStatus.OK)
    async findByLesson(@Param('lessonId') lessonId: string) {
        const assessment = await this.assessmentsService.findByLesson(lessonId);
        if (!assessment) throw new NotFoundException(`Assessment for lesson ${lessonId} not found`);
        return assessment;
    }

    // PATCH /admin/assessments/:assessmentId
    @Patch('assessments/:assessmentId')
    @HttpCode(HttpStatus.OK)
    update(
        @Param('assessmentId') assessmentId: string,
        @Body() dto: UpdateAssessmentDto,
    ) {
        return this.assessmentsService.update(assessmentId, dto);
    }

    // DELETE /admin/assessments/:assessmentId
    @Delete('assessments/:assessmentId')
    @HttpCode(HttpStatus.NO_CONTENT)
    remove(@Param('assessmentId') assessmentId: string) {
        return this.assessmentsService.remove(assessmentId);
    }

    // POST /admin/assessments/:assessmentId/questions
    @Post('assessments/:assessmentId/questions')
    @HttpCode(HttpStatus.CREATED)
    createQuestion(
        @Param('assessmentId') assessmentId: string,
        @Body() dto: CreateQuizQuestionDto,
    ) {
        return this.assessmentsService.createQuestion(assessmentId, dto);
    }

    // POST /admin/assessments/:assessmentId/questions/add
    @Post('assessments/:assessmentId/questions/add')
    @HttpCode(HttpStatus.OK)
    addQuestions(
        @Param('assessmentId') assessmentId: string,
        @Body() dto: AddQuestionsDto,
    ) {
        return this.assessmentsService.addQuestions(assessmentId, dto.questionIds);
    }

    // DELETE /admin/assessments/:assessmentId/questions/:questionId
    @Delete('assessments/:assessmentId/questions/:questionId')
    @HttpCode(HttpStatus.OK)
    removeQuestion(
        @Param('assessmentId') assessmentId: string,
        @Param('questionId') questionId: string,
    ) {
        return this.assessmentsService.removeQuestion(assessmentId, questionId);
    }
}
