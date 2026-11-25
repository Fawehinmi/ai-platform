import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import OpenAI from 'openai';
import { z } from 'zod';
import { LearnerLevelsService } from '../learner-levels/learner-levels.service';
import { MasterySource } from '../skill-mastery/learner-skill-mastery.schema';
import { SkillMasteryService } from '../skill-mastery/skill-mastery.service';
import { SkillsService } from '../skills/skills.service';
import { UsersService } from '../users/users.service';
import { EvaluateTestDto } from './learner-test.dto';
import { PlacementQuestion, PlacementQuestionDocument, QuestionType } from './placement-question.schema';
import { CreatePlacementQuestionDto, GenerateQuestionsDto, UpdatePlacementQuestionDto } from './placement-questions.dto';
import { SkillPlacementResult, SkillPlacementVerdict, SubmitSkillPlacementDto } from './skill-placement.dto';

// Validates what OpenAI returns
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
  gradingStrategy: z.enum(['exact', 'fuzzy', 'ai']).optional().default('exact'),
  explanation: z.string().optional(),
  difficultyEstimate: z.number().min(1).max(5).optional().default(3),
});

const GeneratedQuestionsZod = z.array(PlacementQuestionZod);

const oid = (id: string) => new Types.ObjectId(id);

/**
 * Placement questions belong to either a level or a skill. Both are stored in the
 * levelId field; the id itself tells them apart (a level and a skill never share one).
 */
@Injectable()
export class PlacementQuestionsService {
  private readonly logger = new Logger(PlacementQuestionsService.name);
  private readonly openai: OpenAI;

  private readonly SKILL_QUIZ_SIZE = 5;
  private readonly PASSING_THRESHOLD = 70;

  constructor(
    @InjectModel(PlacementQuestion.name) private readonly questionModel: Model<PlacementQuestionDocument>,
    private readonly levelsService: LearnerLevelsService,
    private readonly configService: ConfigService,
    private readonly usersService: UsersService,
    private readonly skillMasteryService: SkillMasteryService,
    private readonly skillsService: SkillsService,
  ) {
    this.openai = new OpenAI({ apiKey: this.configService.get<string>('openai.apiKey') });
  }

  // ---------------------------------------------------------------- Admin

  async findByLevel(levelId: string): Promise<PlacementQuestionDocument[]> {
    return this.questionModel.find({ levelId: oid(levelId) } as any).sort({ createdAt: -1 }).exec();
  }

  async findOne(id: string): Promise<PlacementQuestionDocument> {
    const question = await this.questionModel.findById(id).exec();
    if (!question) throw new NotFoundException('This question does not exist.');
    return question;
  }

  async create(dto: CreatePlacementQuestionDto): Promise<PlacementQuestionDocument> {
    return this.questionModel.create({ ...dto, levelId: oid(dto.levelId) } as any);
  }

  async update(id: string, dto: UpdatePlacementQuestionDto): Promise<PlacementQuestionDocument> {
    const question = await this.questionModel.findByIdAndUpdate(id, { $set: dto }, { new: true, runValidators: true }).exec();
    if (!question) throw new NotFoundException('This question does not exist.');
    return question;
  }

  async remove(id: string): Promise<void> {
    const result = await this.questionModel.findByIdAndDelete(id).exec();
    if (!result) throw new NotFoundException('This question does not exist.');
  }

  activate(id: string) {
    return this.update(id, { isActive: true });
  }

  deactivate(id: string) {
    return this.update(id, { isActive: false });
  }

  async generate(dto: GenerateQuestionsDto): Promise<PlacementQuestionDocument[]> {
    const { levelId, count, questionTypes } = dto;
    const appName = this.configService.get<string>('appName') ?? 'AI-BBI';

    const typesDescription = questionTypes
      .map((type) =>
        type === QuestionType.MULTIPLE_CHOICE
          ? 'multiple_choice (with 4 options, exactly one isCorrect: true)'
          : 'fill_in_the_gap (with correctAnswer string and gradingStrategy)',
      )
      .join(' and ');

    let contextLine = '';
    let subjectLabel = 'this topic';
    try {
      const skill = await this.skillsService.findOne(levelId);
      contextLine = `Skill: "${skill.name}"\nCategory: "${skill.category}"${skill.description ? `\nDescription: "${skill.description}"` : ''}`;
      subjectLabel = `the skill "${skill.name}"`;
    } catch {
      try {
        const level = await this.levelsService.findOne(levelId);
        contextLine = `Level: "${level.name}"\nLevel description: "${level.description}"`;
        subjectLabel = `the level "${level.name}"`;
      } catch {
        contextLine = `Topic id: "${levelId}"`;
      }
    }

    const prompt = `You are an expert AI and machine learning curriculum designer for ${appName}, an online AI learning institute.

${contextLine}

Task: Generate exactly ${count} placement question(s) that check whether a learner already knows ${subjectLabel}. Test existing knowledge; do not teach new content.

Question type(s): ${typesDescription}

Return ONLY a JSON object of the form {"questions": [...]} with exactly ${count} items. Each item:
- questionText: string
- questionType: "multiple_choice" | "fill_in_the_gap"
- options: array of { id: string, text: string, isCorrect: boolean } - ONLY for multiple_choice, ids "a", "b", "c", "d", exactly one isCorrect: true
- correctAnswer: string - ONLY for fill_in_the_gap
- gradingStrategy: "exact" | "fuzzy" | "ai" - ONLY for fill_in_the_gap
- explanation: string (short, shown after answering)
- difficultyEstimate: number from 1 to 5

If several types are requested, mix them in roughly equal numbers.`;

    let rawJson: string;
    try {
      const completion = await this.openai.chat.completions.create({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.7,
        response_format: { type: 'json_object' },
      });
      const raw = completion.choices[0]?.message?.content ?? '[]';
      const parsed = JSON.parse(raw);
      rawJson = Array.isArray(parsed) ? raw : JSON.stringify(parsed.questions ?? parsed[Object.keys(parsed)[0]] ?? []);
    } catch (error) {
      this.logger.error('OpenAI request failed', (error as Error)?.stack);
      throw new BadRequestException("Questions couldn't be generated right now. Try again in a minute.");
    }

    let validated: z.infer<typeof GeneratedQuestionsZod>;
    try {
      validated = GeneratedQuestionsZod.parse(JSON.parse(rawJson));
    } catch (error) {
      this.logger.error('Generated questions failed validation', (error as Error)?.stack);
      throw new BadRequestException('The generated questions were not in the right format. Try again.');
    }

    const saved = await this.questionModel.insertMany(
      validated.map((question) => ({ ...question, levelId: oid(levelId), isActive: false })),
    );
    return saved as unknown as PlacementQuestionDocument[];
  }

  // ---------------------------------------------------------------- Shared grading

  private isCorrect(question: PlacementQuestionDocument, answer: string): boolean {
    const given = (answer ?? '').trim().toLowerCase();
    if (!given) return false;
    if (question.questionType === QuestionType.FILL_IN_THE_GAP) {
      return Boolean(question.correctAnswer) && question.correctAnswer!.trim().toLowerCase() === given;
    }
    const correct = question.options.find((option) => option.isCorrect);
    return Boolean(correct) && correct!.id.toLowerCase() === given;
  }

  /** First answer per question id only, so a question can't be counted twice. */
  private dedupe(answers: { questionId: string; answer: string }[]): Map<string, string> {
    const map = new Map<string, string>();
    for (const item of answers) {
      if (item?.questionId && Types.ObjectId.isValid(item.questionId) && !map.has(item.questionId)) {
        map.set(item.questionId, item.answer ?? '');
      }
    }
    return map;
  }

  // ---------------------------------------------------------------- Level placement test (older flow)

  async getLearnerTest(levelId: string) {
    const questions = await this.questionModel
      .aggregate([{ $match: { levelId: oid(levelId), isActive: true } }, { $sample: { size: 5 } }])
      .exec();
    return questions.map((question) => ({
      _id: question._id,
      levelId: question.levelId,
      questionText: question.questionText,
      questionType: question.questionType,
      options: (question.options ?? []).map((option: any) => ({ id: option.id, text: option.text })),
      difficultyEstimate: question.difficultyEstimate,
    }));
  }

  async evaluateLearnerTest(userId: string, dto: EvaluateTestDto) {
    const answers = this.dedupe(dto.answers);
    const questions = await this.questionModel
      .find({ _id: { $in: [...answers.keys()].map(oid) }, levelId: oid(dto.levelId), isActive: true } as any)
      .exec();

    const score = questions.filter((question) => this.isCorrect(question, answers.get(question._id.toString()) ?? '')).length;
    const total = questions.length;
    const percentage = total > 0 ? (score / total) * 100 : 0;
    let assignedLevelId = dto.levelId;

    if (percentage < 60) {
      const allLevels = await this.levelsService.findAll();
      const index = allLevels.findIndex((level) => level._id.toString() === dto.levelId);
      if (index > 0) assignedLevelId = allLevels[index - 1]._id.toString();
    }

    await this.usersService.updateUserLevel(userId, assignedLevelId);
    return { score, total, percentage, passed: percentage >= 60, assignedLevelId };
  }

  // ---------------------------------------------------------------- Skill check (onboarding)

  /** Up to 5 random active questions per skill, with answers removed. */
  async getSkillQuiz(skillIds: string[]) {
    return Promise.all(
      skillIds.map(async (skillId) => {
        const questions = await this.questionModel
          .aggregate([{ $match: { levelId: oid(skillId), isActive: true } }, { $sample: { size: this.SKILL_QUIZ_SIZE } }])
          .exec();
        return {
          skillId,
          questions: questions.map((question) => ({
            _id: question._id,
            questionText: question.questionText,
            questionType: question.questionType,
            options: (question.options ?? []).map((option: any) => ({ id: option.id, text: option.text })),
            difficultyEstimate: question.difficultyEstimate,
          })),
        };
      }),
    );
  }

  /**
   * Grades the skill check and grants mastery for skills that pass.
   * Every answer must be to an active question of that same skill, each question
   * counts once, and the learner must answer as many questions as the check asked.
   */
  async evaluateSkillPlacement(learnerId: string, dto: SubmitSkillPlacementDto): Promise<SkillPlacementResult> {
    const verdicts: SkillPlacementVerdict[] = [];
    const masteredSkillIds: string[] = [];
    const failedSkillIds: string[] = [];
    const seenSkills = new Set<string>();

    for (const { skillId, answers } of dto.results) {
      if (seenSkills.has(skillId)) continue;
      seenSkills.add(skillId);

      const skillObjectId = oid(skillId);
      const answerMap = this.dedupe(answers);
      const questions = await this.questionModel
        .find({ _id: { $in: [...answerMap.keys()].map(oid) }, levelId: skillObjectId, isActive: true } as any)
        .exec();

      const available = await this.questionModel.countDocuments({ levelId: skillObjectId, isActive: true } as any).exec();
      const required = Math.min(this.SKILL_QUIZ_SIZE, available);
      if (required === 0) continue;
      if (questions.length < required) {
        throw new BadRequestException(`Answer all ${required} questions for each skill you selected.`);
      }

      const correct = questions.filter((question) => this.isCorrect(question, answerMap.get(question._id.toString()) ?? '')).length;
      const total = questions.length;
      const percentage = Math.round((correct / total) * 100);
      const passed = percentage >= this.PASSING_THRESHOLD;

      let skillName = skillId;
      try {
        skillName = (await this.skillsService.findOne(skillId)).name;
      } catch {
        // skill deleted; keep the id as its name
      }

      if (passed) {
        await this.skillMasteryService.grantSkill(learnerId, skillId, { source: MasterySource.PLACEMENT_TEST, score: percentage });
        masteredSkillIds.push(skillId);
      } else {
        failedSkillIds.push(skillId);
      }
      verdicts.push({ skillId, skillName, score: correct, total, percentage, passed });
    }

    await this.usersService.markOnboardingComplete(learnerId);
    return { verdicts, masteredSkillIds, failedSkillIds };
  }
}
