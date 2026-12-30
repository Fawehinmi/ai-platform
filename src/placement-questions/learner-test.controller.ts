import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query, UseGuards, Request, BadRequestException } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { LearnerGuard } from '../auth/learner.guard';
import { PlacementQuestionsService } from './placement-questions.service';
import type { EvaluateTestDto } from './learner-test.dto';
import { EvaluateTestDtoZod } from './learner-test.dto';
import { GetSkillQuizDtoZod, SubmitSkillPlacementDtoZod } from './skill-placement.dto';

@UseGuards(AuthGuard, LearnerGuard)
@Controller('learner/placement-test')
export class LearnerTestController {
    constructor(private readonly questionsService: PlacementQuestionsService) {}

    // ─── Legacy level-based test ───────────────────────────────────────────────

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

    // ─── Skill-based placement quiz ────────────────────────────────────────────

    /**
     * GET /learner/placement-test/skills?skillIds=id1,id2,id3
     * Returns per-skill question sets (answers stripped).
     */
    @Get('skills')
    @HttpCode(HttpStatus.OK)
    async getSkillQuiz(@Query('skillIds') raw: string) {
        if (!raw) throw new BadRequestException('skillIds query param is required');
        const skillIds = raw.split(',').map((s) => s.trim()).filter(Boolean);
        const parsed = GetSkillQuizDtoZod.safeParse({ skillIds });
        if (!parsed.success) {
            throw new BadRequestException(parsed.error.flatten().fieldErrors);
        }
        return this.questionsService.getSkillQuiz(parsed.data.skillIds);
    }

    /**
     * POST /learner/placement-test/skills/evaluate
     * Body: { results: [{ skillId, answers: [{ questionId, answer }] }] }
     * Scores all skills, writes mastery records, returns per-skill verdicts.
     */
    @Post('skills/evaluate')
    @HttpCode(HttpStatus.OK)
    async evaluateSkillPlacement(@Request() req, @Body() body: unknown) {
        const parsed = SubmitSkillPlacementDtoZod.safeParse(body);
        if (!parsed.success) {
            throw new BadRequestException(parsed.error.flatten().fieldErrors);
        }
        return this.questionsService.evaluateSkillPlacement(req.user.sub, parsed.data);
    }
}
