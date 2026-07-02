import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query, UseGuards, Request, BadRequestException } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { PlacementQuestionsService } from './placement-questions.service';
import type { EvaluateTestDto } from './learner-test.dto';
import { EvaluateTestDtoZod } from './learner-test.dto';

@UseGuards(AuthGuard)
@Controller('learner/placement-test')
export class LearnerTestController {
    constructor(private readonly questionsService: PlacementQuestionsService) {}

    @Get()
    @HttpCode(HttpStatus.OK)
    async getTestForLevel(@Query('levelId') levelId: string) {
        if (!levelId) throw new BadRequestException('levelId is required');
        return this.questionsService.getLearnerTest(levelId);
    }

    @Post('evaluate')
    @HttpCode(HttpStatus.OK)
    async evaluateTest(@Request() req, @Body() dto: EvaluateTestDto) {
        const parsed = EvaluateTestDtoZod.safeParse(dto);
        if (!parsed.success) {
            throw new BadRequestException(parsed.error.flatten().fieldErrors);
        }
        return this.questionsService.evaluateLearnerTest(req.user.sub, parsed.data);
    }
}
