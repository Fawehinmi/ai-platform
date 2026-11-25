import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Course } from '../courses/course.schema';
import { PlacementQuestion, QuestionType } from '../placement-questions/placement-question.schema';
import { Programme } from '../programmes/programme.schema';
import { MasterySource } from '../skill-mastery/learner-skill-mastery.schema';
import { SkillMasteryService } from '../skill-mastery/skill-mastery.service';
import { SkillVerdict } from './application.schema';
import { SubmitPlacementDto } from './applications.dto';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(id);
const QUESTIONS_PER_SKILL = 3;
const PASS_PERCENTAGE = 70;

interface LevelSkills {
  levelId: string;
  levelName: string;
  skills: { _id: string; name: string }[];
}

/**
 * The programme placement test checks the skills each level teaches (the skills its courses grant).
 * The final level is never tested: everyone has to take it.
 * The suggested starting level is the first level whose skills the applicant hasn't all passed.
 */
@Injectable()
export class ProgrammePlacementService {
  constructor(
    @InjectModel(Programme.name) private readonly programmeModel: Model<any>,
    @InjectModel(Course.name) private readonly courseModel: Model<any>,
    @InjectModel(PlacementQuestion.name) private readonly questionModel: Model<any>,
    private readonly skillMastery: SkillMasteryService,
  ) {}

  /** Levels in order, each with the skills its courses grant */
  async levelSkills(programmeId: string | Types.ObjectId): Promise<LevelSkills[]> {
    const programme = await this.programmeModel.findById(programmeId).select('levels').lean().exec();
    const levels = [...(programme?.levels ?? [])].sort((a: any, b: any) => a.order - b.order);
    const courses = await this.courseModel
      .find({ programmeId: oid(programmeId) })
      .select('programmeLevelId grantedSkills')
      .populate('grantedSkills', 'name')
      .lean()
      .exec();

    return levels.map((level: any) => {
      const skills = new Map<string, string>();
      for (const course of courses) {
        if (course.programmeLevelId?.toString() !== level._id.toString()) continue;
        for (const skill of course.grantedSkills ?? []) {
          if (skill?._id) skills.set(skill._id.toString(), skill.name);
        }
      }
      return {
        levelId: level._id.toString(),
        levelName: level.name,
        skills: Array.from(skills, ([_id, name]) => ({ _id, name })),
      };
    });
  }

  async firstLevelId(programmeId: string | Types.ObjectId): Promise<string | null> {
    const levels = await this.levelSkills(programmeId);
    return levels[0]?.levelId ?? null;
  }

  /** True if at least one skill before the final level has active questions */
  async hasTest(programmeId: string | Types.ObjectId): Promise<boolean> {
    const testable = (await this.levelSkills(programmeId)).slice(0, -1);
    const skillIds = testable.flatMap((level) => level.skills.map((skill) => oid(skill._id)));
    if (skillIds.length === 0) return false;
    return Boolean(await this.questionModel.exists({ levelId: { $in: skillIds }, isActive: true }));
  }

  /** Up to 3 random questions per testable skill, grouped by level, with answers removed */
  async buildTest(programmeId: string | Types.ObjectId) {
    const testable = (await this.levelSkills(programmeId)).slice(0, -1);
    const levels: {
      levelId: string;
      levelName: string;
      skills: { skillId: string; skillName: string; questions: unknown[] }[];
    }[] = [];

    for (const level of testable) {
      const skills: { skillId: string; skillName: string; questions: unknown[] }[] = [];
      for (const skill of level.skills) {
        const questions = await this.questionModel
          .aggregate([{ $match: { levelId: oid(skill._id), isActive: true } }, { $sample: { size: QUESTIONS_PER_SKILL } }])
          .exec();
        if (questions.length === 0) continue;
        skills.push({
          skillId: skill._id,
          skillName: skill.name,
          questions: questions.map((question: any) => ({
            _id: question._id,
            questionText: question.questionText,
            questionType: question.questionType,
            options: (question.options ?? []).map((option: any) => ({ id: option.id, text: option.text })),
          })),
        });
      }
      if (skills.length) levels.push({ levelId: level.levelId, levelName: level.levelName, skills });
    }
    return { levels, questionsPerSkill: QUESTIONS_PER_SKILL, passPercentage: PASS_PERCENTAGE };
  }

  /** Grades the test, grants mastered skills, and suggests a starting level. */
  async evaluate(
    learnerId: string,
    programmeId: string | Types.ObjectId,
    dto: SubmitPlacementDto,
  ): Promise<{ verdicts: SkillVerdict[]; recommendedLevelId: Types.ObjectId | null }> {
    const allLevels = await this.levelSkills(programmeId);
    if (allLevels.length === 0) return { verdicts: [], recommendedLevelId: null };
    const testable = allLevels.slice(0, -1);

    const skillLevel = new Map<string, { levelId: string; name: string }>();
    for (const level of testable) {
      for (const skill of level.skills) skillLevel.set(skill._id, { levelId: level.levelId, name: skill.name });
    }

    const verdicts = new Map<string, SkillVerdict>();
    for (const result of dto.results) {
      const info = skillLevel.get(result.skillId);
      if (!info || verdicts.has(result.skillId)) continue;

      const answers = new Map<string, string>();
      for (const item of result.answers) {
        if (!answers.has(item.questionId)) answers.set(item.questionId, item.answer ?? '');
      }

      const skillObjectId = oid(result.skillId);
      const questions = await this.questionModel
        .find({ _id: { $in: [...answers.keys()].map(oid) }, levelId: skillObjectId, isActive: true })
        .exec();
      const available = await this.questionModel.countDocuments({ levelId: skillObjectId, isActive: true }).exec();
      const required = Math.min(QUESTIONS_PER_SKILL, available);
      if (required === 0) continue;
      if (questions.length < required) {
        throw new BadRequestException(`Answer all the questions for ${info.name}, or skip that skill.`);
      }

      const correct = questions.filter((question: any) => this.isCorrect(question, answers.get(question._id.toString()) ?? '')).length;
      const percentage = Math.round((correct / questions.length) * 100);
      const passed = percentage >= PASS_PERCENTAGE;
      if (passed) {
        await this.skillMastery.grantSkill(learnerId, result.skillId, { source: MasterySource.PLACEMENT_TEST, score: percentage });
      }
      verdicts.set(result.skillId, {
        skillId: skillObjectId,
        skillName: info.name,
        levelId: oid(info.levelId),
        correct,
        total: questions.length,
        percentage,
        passed,
      } as SkillVerdict);
    }

    // Skipped skills count as not passed
    for (const [skillId, info] of skillLevel) {
      if (!verdicts.has(skillId)) {
        verdicts.set(skillId, {
          skillId: oid(skillId),
          skillName: info.name,
          levelId: oid(info.levelId),
          correct: 0,
          total: 0,
          percentage: 0,
          passed: false,
        } as SkillVerdict);
      }
    }

    // Start at the first level that isn't fully passed
    let recommended = allLevels[allLevels.length - 1].levelId;
    for (const level of testable) {
      const levelVerdicts = [...verdicts.values()].filter((verdict) => verdict.levelId?.toString() === level.levelId && verdict.total > 0);
      const allPassed = levelVerdicts.length > 0 && levelVerdicts.every((verdict) => verdict.passed);
      const untestedSkills = [...verdicts.values()].some((verdict) => verdict.levelId?.toString() === level.levelId && verdict.total === 0);
      if (!allPassed || untestedSkills) {
        recommended = level.levelId;
        break;
      }
    }

    return { verdicts: [...verdicts.values()], recommendedLevelId: oid(recommended) };
  }

  private isCorrect(question: any, answer: string): boolean {
    const given = (answer ?? '').trim().toLowerCase();
    if (!given) return false;
    if (question.questionType === QuestionType.FILL_IN_THE_GAP) {
      return Boolean(question.correctAnswer) && question.correctAnswer.trim().toLowerCase() === given;
    }
    const correct = (question.options ?? []).find((option: any) => option.isCorrect);
    return Boolean(correct) && correct.id.toLowerCase() === given;
  }
}
