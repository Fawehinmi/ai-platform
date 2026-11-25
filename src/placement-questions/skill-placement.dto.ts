import { z } from 'zod';

// ─── Request: learner selects which skills they know ──────────────────────────
export const GetSkillQuizDtoZod = z.object({
    skillIds: z.array(z.string().min(1)).min(1),
});
export type GetSkillQuizDto = z.infer<typeof GetSkillQuizDtoZod>;

// ─── One answer ───────────────────────────────────────────────────────────────
const AnswerZod = z.object({
    questionId: z.string().min(1),
    answer: z.string().min(1),
});

// ─── Per-skill result block ───────────────────────────────────────────────────
const SkillResultZod = z.object({
    skillId: z.string().min(1),
    answers: z.array(AnswerZod).min(1),
});

// ─── Submit full skill placement ──────────────────────────────────────────────
export const SubmitSkillPlacementDtoZod = z.object({
    results: z.array(SkillResultZod).min(1),
});
export type SubmitSkillPlacementDto = z.infer<typeof SubmitSkillPlacementDtoZod>;

// ─── Response shape ───────────────────────────────────────────────────────────
export interface SkillPlacementVerdict {
    skillId: string;
    skillName: string;
    score: number;        // correct answers
    total: number;        // total questions answered
    percentage: number;
    passed: boolean;      // percentage >= PASSING_THRESHOLD
}

export interface SkillPlacementResult {
    verdicts: SkillPlacementVerdict[];
    masteredSkillIds: string[];
    failedSkillIds: string[];
}
