import {
    BadRequestException,
    Injectable,
    Logger,
    NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import OpenAI from 'openai';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import {
    PlacementQuestion,
    PlacementQuestionDocument,
    QuestionType,
    GradingStrategy,
} from './placement-question.schema';
import {
    CreatePlacementQuestionDto,
    GenerateQuestionsDto,
    UpdatePlacementQuestionDto,
} from './placement-questions.dto';
import { LearnerLevelsService } from '../learner-levels/learner-levels.service';
import { UsersService } from '../users/users.service';
import { EvaluateTestDto } from './learner-test.dto';
import { SubmitSkillPlacementDto, SkillPlacementResult } from './skill-placement.dto';
import { SkillMasteryService } from '../skill-mastery/skill-mastery.service';
import { MasterySource } from '../skill-mastery/learner-skill-mastery.schema';
import { SkillsService } from '../skills/skills.service';

// ─── Zod schema for validating OpenAI response ────────────────────────────────
const QuestionOptionZod = z.object({
    id: z.string(),
    text: z.string(),
    isCorrect: z.boolean().optional().default(false),
});

const PlacementQuestionZod = z.object({
    questionText: z.string().min(5),
    questionType: z.enum(['multiple_choice', 'fill_in_the_gap']),
    options: z.array(QuestionOptionZod).optional().default([]),
    correctAnswer: z.string().optional(),
    gradingStrategy: z
        .enum(['exact', 'fuzzy', 'ai'])
        .optional()
        .default('exact'),
    explanation: z.string().optional(),
    difficultyEstimate: z.number().min(1).max(5).optional().default(3),
});

const GeneratedQuestionsZod = z.array(PlacementQuestionZod);

@Injectable()
export class PlacementQuestionsService {
    private readonly logger = new Logger(PlacementQuestionsService.name);
    private readonly openai: OpenAI;

    private readonly SKILL_QUIZ_SIZE = 5;
    private readonly PASSING_THRESHOLD = 70; // percent

    constructor(
        @InjectModel(PlacementQuestion.name)
        private readonly questionModel: Model<PlacementQuestionDocument>,
        private readonly levelsService: LearnerLevelsService,
        private readonly configService: ConfigService,
        private readonly usersService: UsersService,
        private readonly skillMasteryService: SkillMasteryService,
        private readonly skillsService: SkillsService,
    ) {
        this.openai = new OpenAI({
            apiKey: this.configService.get<string>('openai.apiKey'),
        });
    }

    async findByLevel(levelId: string): Promise<PlacementQuestionDocument[]> {
        return this.questionModel
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            .find({ levelId: new Types.ObjectId(levelId) } as any)
            .sort({ createdAt: -1 })
            .exec();
    }

    async findOne(id: string): Promise<PlacementQuestionDocument> {
        const q = await this.questionModel.findById(id).exec();
        if (!q) throw new NotFoundException(`Question ${id} not found`);
        return q;
    }

    async create(dto: CreatePlacementQuestionDto): Promise<PlacementQuestionDocument> {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        return this.questionModel.create({
            ...dto,
            levelId: new Types.ObjectId(dto.levelId),
        } as any);
    }

    async update(
        id: string,
        dto: UpdatePlacementQuestionDto,
    ): Promise<PlacementQuestionDocument> {
        const q = await this.questionModel
            .findByIdAndUpdate(id, { $set: dto }, { new: true, runValidators: true })
            .exec();
        if (!q) throw new NotFoundException(`Question ${id} not found`);
        return q;
    }

    async remove(id: string): Promise<void> {
        const result = await this.questionModel.findByIdAndDelete(id).exec();
        if (!result) throw new NotFoundException(`Question ${id} not found`);
    }

    async activate(id: string): Promise<PlacementQuestionDocument> {
        return this.update(id, { isActive: true });
    }

    async deactivate(id: string): Promise<PlacementQuestionDocument> {
        return this.update(id, { isActive: false });
    }

    async generate(dto: GenerateQuestionsDto): Promise<PlacementQuestionDocument[]> {
        const { levelId, count, questionTypes } = dto;

        const typesDescription = questionTypes
            .map((t) =>
                t === QuestionType.MULTIPLE_CHOICE
                    ? 'multiple_choice (with 4 options, exactly one isCorrect: true)'
                    : 'fill_in_the_gap (with correctAnswer string and gradingStrategy)',
            )
            .join(' and ');

        let contextLine = '';
        let subjectLabel = 'this topic';

        try {
            const skill = await this.skillsService.findOne(levelId);
            contextLine = `Skill: "${skill.name}"\nCategory: "${skill.category}"${
                skill.description ? `\nDescription: "${skill.description}"` : ''
            }`;
            subjectLabel = `the skill "${skill.name}"`;
        } catch {
            try {
                const level = await this.levelsService.findOne(levelId);
                contextLine = `Level: "${level.name}"\nLevel Description: "${level.description}"`;
                subjectLabel = `the level "${level.name}"`;
            } catch {
                contextLine = `Topic ID: "${levelId}"`;
            }
        }

        const prompt = `You are an expert AI/ML curriculum designer for an online learning platform called AIWIZ LMS.

${contextLine}

Task: Generate exactly ${count} placement test question(s) to assess whether a learner already has knowledge of ${subjectLabel}. Questions must test the KNOWLEDGE of this skill/topic — not teach new content.

Question type(s) to generate: ${typesDescription}

Return ONLY a valid JSON array (no markdown, no extra text) with exactly ${count} objects.

Each object must follow this shape:
- questionText: string (the question)
- questionType: "multiple_choice" | "fill_in_the_gap"
- options: array of { id: string, text: string, isCorrect: boolean } — ONLY for multiple_choice, use ids like "a", "b", "c", "d" with exactly one isCorrect: true
- correctAnswer: string — ONLY for fill_in_the_gap
- gradingStrategy: "exact" | "fuzzy" | "ai" — ONLY for fill_in_the_gap
- explanation: string (brief explanation shown after answering)
- difficultyEstimate: number 1–5

Mix question types proportionally if multiple types requested.`;

        let rawJson: string;
        try {
            const completion = await this.openai.chat.completions.create({
                model: 'gpt-4o-mini',
                messages: [{ role: 'user', content: prompt }],
                temperature: 0.7,
                response_format: { type: 'json_object' },
            });
            // gpt-4o-mini with json_object wraps in an object; unwrap if needed
            const raw = completion.choices[0]?.message?.content ?? '[]';
            // Try to extract an array — model may wrap it as {"questions": [...]}
            const parsed = JSON.parse(raw);
            rawJson = Array.isArray(parsed)
                ? raw
                : JSON.stringify(
                      parsed.questions ?? parsed[Object.keys(parsed)[0]] ?? [],
                  );
        } catch (err) {
            this.logger.error('OpenAI API error', err);
            throw new BadRequestException('Failed to generate questions from OpenAI');
        }

        // Validate with Zod
        let validated: z.infer<typeof GeneratedQuestionsZod>;
        try {
            validated = GeneratedQuestionsZod.parse(JSON.parse(rawJson));
        } catch (err) {
            this.logger.error('Zod validation failed', err);
            throw new BadRequestException(
                'AI returned malformed question data. Please try again.',
            );
        }

        // Persist with isActive: false
        const saved = await this.questionModel.insertMany(
            validated.map((q) => ({
                ...q,
                levelId: new Types.ObjectId(levelId),
                isActive: false,
            })),
        );

        return saved as unknown as PlacementQuestionDocument[];
    }

    async getLearnerTest(levelId: string) {
        // Fetch up to 5 random active questions for this level
        const rawQuestions = await this.questionModel.aggregate([
            { $match: { levelId: new Types.ObjectId(levelId), isActive: true } },
            { $sample: { size: 5 } }
        ]).exec();

        // Explicitly map only safe fields to guarantee answers are NEVER sent to the frontend
        return rawQuestions.map(q => ({
            _id: q._id,
            levelId: q.levelId,
            questionText: q.questionText,
            questionType: q.questionType,
            options: q.options ? q.options.map((o: any) => ({ id: o.id, text: o.text })) : [],
            difficultyEstimate: q.difficultyEstimate,
        }));
    }

    async evaluateLearnerTest(userId: string, dto: EvaluateTestDto) {
        let score = 0;
        const total = dto.answers.length;
        
        for (const ans of dto.answers) {
            const q = await this.questionModel.findById(ans.questionId).exec();
            if (!q) continue;

            if (q.questionType === QuestionType.MULTIPLE_CHOICE) {
                const correctOpt = q.options.find(o => o.isCorrect);
                if (correctOpt && correctOpt.id === ans.answer) {
                    score++;
                }
            } else if (q.questionType === QuestionType.FILL_IN_THE_GAP) {
                if (q.correctAnswer && q.correctAnswer.toLowerCase().trim() === ans.answer.toLowerCase().trim()) {
                    score++;
                }
            }
        }

        const percentage = total > 0 ? (score / total) * 100 : 0;
        let assignedLevelId = dto.levelId;

        // Threshold is 60%. If below, fallback to lower level
        if (percentage < 60) {
            const targetLevel = await this.levelsService.findOne(dto.levelId);
            if (targetLevel) {
                const allLevels = await this.levelsService.findAll();
                const idx = allLevels.findIndex(l => l._id.toString() === dto.levelId);
                if (idx > 0) {
                    assignedLevelId = allLevels[idx - 1]._id.toString();
                }
            }
        }

        await this.usersService.updateUserLevel(userId, assignedLevelId);

        return {
            score,
            total,
            percentage,
            passed: percentage >= 60,
            assignedLevelId,
        };
    }

    // ─── Skill-based placement quiz ─────────────────────────────────────────────

    /**
     * For each requested skill, sample up to SKILL_QUIZ_SIZE active questions
     * tagged with that skill and return them stripped of answers.
     */
    async getSkillQuiz(skillIds: string[]) {
        const perSkill = await Promise.all(
            skillIds.map(async (skillId) => {
                const questions = await this.questionModel.aggregate([
                    {
                        $match: {
                            levelId: new Types.ObjectId(skillId),
                            isActive: true,
                        },
                    },
                    { $sample: { size: this.SKILL_QUIZ_SIZE } },
                ]).exec();

                return {
                    skillId,
                    questions: questions.map((q) => ({
                        _id: q._id,
                        questionText: q.questionText,
                        questionType: q.questionType,
                        options: (q.options ?? []).map((o: any) => ({ id: o.id, text: o.text })),
                        difficultyEstimate: q.difficultyEstimate,
                    })),
                };
            }),
        );

        return perSkill;
    }

    /**
     * Score each skill quiz, write LearnerSkillMastery for skills that pass,
     * and return a per-skill verdict plus the full mastery snapshot.
     */
    async evaluateSkillPlacement(
        learnerId: string,
        dto: SubmitSkillPlacementDto,
    ): Promise<SkillPlacementResult> {
        const masteredSkillIds: string[] = [];
        const failedSkillIds: string[] = [];

        const verdicts = await Promise.all(
            dto.results.map(async ({ skillId, answers }) => {
                let correct = 0;

                for (const ans of answers) {
                    const q = await this.questionModel.findById(ans.questionId).exec();
                    if (!q) continue;

                    if (q.questionType === QuestionType.MULTIPLE_CHOICE) {
                        const correctOpt = q.options.find((o) => o.isCorrect);
                        if (correctOpt && correctOpt.id === ans.answer) correct++;
                    } else if (q.questionType === QuestionType.FILL_IN_THE_GAP) {
                        if (
                            q.correctAnswer &&
                            q.correctAnswer.toLowerCase().trim() ===
                                ans.answer.toLowerCase().trim()
                        ) {
                            correct++;
                        }
                    }
                }

                const total = answers.length;
                const percentage = total > 0 ? Math.round((correct / total) * 100) : 0;
                const passed = percentage >= this.PASSING_THRESHOLD;

                // Fetch skill name for the verdict
                let skillName = skillId;
                try {
                    const skill = await this.skillsService.findOne(skillId);
                    skillName = skill.name;
                } catch {
                    // skill not found — use id as fallback
                }

                if (passed) {
                    await this.skillMasteryService.grantSkill(learnerId, skillId, {
                        source: MasterySource.PLACEMENT_TEST,
                        score: percentage,
                    });
                    masteredSkillIds.push(skillId);
                } else {
                    failedSkillIds.push(skillId);
                }

                return { skillId, skillName, score: correct, total, percentage, passed };
            }),
        );

        return { verdicts, masteredSkillIds, failedSkillIds };
    }
}
