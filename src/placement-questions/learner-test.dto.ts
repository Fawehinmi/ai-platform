import { z } from 'zod';

export const EvaluateTestDtoZod = z.object({
    levelId: z.string(),
    answers: z.array(z.object({
        questionId: z.string(),
        answer: z.string()
    }))
});

export type EvaluateTestDto = z.infer<typeof EvaluateTestDtoZod>;
