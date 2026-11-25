import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Enrollment } from '../enrollments/enrollment.schema';
import { LearnerAccessService } from '../learner-access/learner-access.service';
import { Lesson } from '../lessons/lesson.schema';
import { PlacementQuestion, PlacementQuestionDocument, QuestionType } from '../placement-questions/placement-question.schema';
import { hasAnyRole, UserRole } from '../users/roles';
import { Assessment, AssessmentDocument } from './assessment.schema';
import { CreateAssessmentDto, CreateQuizQuestionDto, UpdateAssessmentDto } from './assessments.dto';
import { QuizAttempt, QuizAttemptDocument } from './quiz-attempt.schema';

const oid = (id: string) => new Types.ObjectId(id);
const STAFF_ROLES = [UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR];

@Injectable()
export class AssessmentsService {
  constructor(
    @InjectModel(Assessment.name) private readonly assessmentModel: Model<AssessmentDocument>,
    @InjectModel(Lesson.name) private readonly lessonModel: Model<any>,
    @InjectModel(PlacementQuestion.name) private readonly questionModel: Model<PlacementQuestionDocument>,
    @InjectModel(QuizAttempt.name) private readonly attemptModel: Model<QuizAttemptDocument>,
    @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<any>,
    private readonly learnerAccess: LearnerAccessService,
  ) {}

  // ---------------------------------------------------------------- Staff (access is checked in the controller)

  async create(lessonId: string, courseId: string, dto: CreateAssessmentDto): Promise<AssessmentDocument> {
    const existing = await this.assessmentModel.exists({ lessonId: oid(lessonId) as any });
    if (existing) throw new BadRequestException('This lesson already has a quiz.');

    const assessment = await this.assessmentModel.create({
      ...dto,
      lessonId: oid(lessonId) as any,
      courseId: oid(courseId) as any,
    });
    await this.lessonModel.findByIdAndUpdate(lessonId, { $set: { assessmentId: assessment._id } }).exec();
    return assessment;
  }

  async findByLesson(lessonId: string): Promise<AssessmentDocument | null> {
    return this.assessmentModel.findOne({ lessonId: oid(lessonId) as any }).populate('questions').exec();
  }

  async findOne(id: string): Promise<AssessmentDocument> {
    const assessment = await this.assessmentModel.findById(id).populate('questions').exec();
    if (!assessment) throw new NotFoundException('This quiz does not exist.');
    return assessment;
  }

  async update(id: string, dto: UpdateAssessmentDto): Promise<AssessmentDocument> {
    const existing = await this.assessmentModel.findById(id).exec();
    if (!existing) throw new NotFoundException('This quiz does not exist.');

    const willBeRequired = dto.isRequired ?? existing.isRequired;
    if (willBeRequired && existing.questions.length === 0) {
      throw new BadRequestException('Add at least one question before making the quiz required.');
    }

    const updated = await this.assessmentModel
      .findByIdAndUpdate(id, { $set: dto }, { new: true, runValidators: true })
      .populate('questions')
      .exec();
    return updated!;
  }

  /** Deletes the quiz, the questions written for it and everyone's attempts. */
  async remove(id: string): Promise<void> {
    const assessment = await this.assessmentModel.findById(id).exec();
    if (!assessment) throw new NotFoundException('This quiz does not exist.');

    await this.questionModel.deleteMany({ assessmentId: assessment._id } as any).exec();
    await this.attemptModel.deleteMany({ assessmentId: assessment._id } as any).exec();
    await this.lessonModel.findByIdAndUpdate(assessment.lessonId, { $unset: { assessmentId: '' } }).exec();
    await this.assessmentModel.findByIdAndDelete(id).exec();
  }

  async addQuestions(id: string, questionIds: string[]): Promise<AssessmentDocument> {
    const assessment = await this.assessmentModel.findById(id).exec();
    if (!assessment) throw new NotFoundException('This quiz does not exist.');

    const updated = await this.assessmentModel
      .findByIdAndUpdate(id, { $addToSet: { questions: { $each: questionIds.map(oid) as any } } }, { new: true })
      .populate('questions')
      .exec();
    return updated!;
  }

  async createQuestion(assessmentId: string, dto: CreateQuizQuestionDto): Promise<AssessmentDocument> {
    const assessment = await this.assessmentModel.findById(assessmentId).exec();
    if (!assessment) throw new NotFoundException('This quiz does not exist.');

    const normalizedAnswer = (dto.correctAnswer ?? '').trim();
    let options: { id: string; text: string; isCorrect: boolean }[] = [];

    if (dto.questionType === 'multiple_choice' && dto.options) {
      options = dto.options.map((option) => ({
        id: option.id,
        text: option.text,
        isCorrect: option.id.toLowerCase() === normalizedAnswer.toLowerCase(),
      }));
    } else if (dto.questionType === 'true_false') {
      options = [
        { id: 'true', text: 'True', isCorrect: normalizedAnswer.toLowerCase() === 'true' },
        { id: 'false', text: 'False', isCorrect: normalizedAnswer.toLowerCase() === 'false' },
      ];
    }

    const questionType =
      dto.questionType === 'true_false'
        ? QuestionType.TRUE_FALSE
        : dto.questionType === 'fill_in_the_gap'
          ? QuestionType.FILL_IN_THE_GAP
          : QuestionType.MULTIPLE_CHOICE;

    const question = await this.questionModel.create({
      questionText: dto.questionText.trim(),
      questionType,
      options,
      correctAnswer: normalizedAnswer,
      explanation: dto.explanation?.trim() || undefined,
      assessmentId: oid(assessmentId) as any,
      isActive: true,
    });

    const updated = await this.assessmentModel
      .findByIdAndUpdate(assessmentId, { $push: { questions: question._id } }, { new: true })
      .populate('questions')
      .exec();
    return updated!;
  }

  async removeQuestion(assessmentId: string, questionId: string): Promise<AssessmentDocument> {
    const assessment = await this.assessmentModel.findById(assessmentId).exec();
    if (!assessment) throw new NotFoundException('This quiz does not exist.');

    if (assessment.isRequired && assessment.questions.length <= 1) {
      throw new BadRequestException('A required quiz needs at least one question. Make the quiz optional first, or add another question.');
    }

    await this.questionModel.deleteOne({ _id: oid(questionId), assessmentId: assessment._id } as any).exec();
    const updated = await this.assessmentModel
      .findByIdAndUpdate(assessmentId, { $pull: { questions: oid(questionId) as any } }, { new: true })
      .populate('questions')
      .exec();
    return updated!;
  }

  // ---------------------------------------------------------------- Learners

  /** Only enrolled learners and staff can open or submit a course's quizzes. */
  private async assertCanTake(assessment: AssessmentDocument, userId: string, roles?: readonly string[]): Promise<void> {
    if (hasAnyRole(roles, STAFF_ROLES)) return;
    const enrolled = (await this.learnerAccess.check(userId, assessment.courseId.toString())).allowed;
    if (!enrolled) throw new ForbiddenException('Enroll in this course to take its quizzes.');
  }

  async getStudentQuiz(assessmentId: string, userId: string, roles?: readonly string[]) {
    const assessment = await this.assessmentModel.findById(assessmentId).populate('questions').exec();
    if (!assessment) throw new NotFoundException('This quiz does not exist.');
    await this.assertCanTake(assessment, userId, roles);

    // Never send correct answers or explanations before submission
    const questions = (assessment.questions as any[]).map((question) => ({
      _id: question._id.toString(),
      questionText: question.questionText,
      questionType: question.questionType,
      options: (question.options || []).map((option: any) => ({ id: option.id, text: option.text })),
    }));

    return {
      _id: assessment._id.toString(),
      lessonId: assessment.lessonId?.toString(),
      courseId: assessment.courseId?.toString(),
      title: assessment.title,
      instructions: assessment.instructions,
      passMark: assessment.passMark,
      isRequired: assessment.isRequired,
      questions,
    };
  }

  async submitQuiz(
    assessmentId: string,
    userId: string,
    submittedAnswers: { questionId: string; answer: string }[],
    roles?: readonly string[],
  ) {
    const assessment = await this.assessmentModel.findById(assessmentId).populate('questions').exec();
    if (!assessment) throw new NotFoundException('This quiz does not exist.');
    await this.assertCanTake(assessment, userId, roles);

    const questions = (assessment.questions as any[]) || [];
    const answerMap = new Map<string, string>();
    for (const item of submittedAnswers || []) {
      if (item?.questionId) answerMap.set(item.questionId.toString(), item.answer ?? '');
    }

    let score = 0;
    const evaluatedAnswers: { questionId: string; correct: boolean; yourAnswer: string; correctAnswer: string; explanation?: string }[] = [];

    for (const question of questions) {
      const questionId = question._id.toString();
      const yourAnswer = (answerMap.get(questionId) ?? '').trim();
      const expectedAnswer = (question.correctAnswer ?? '').trim();
      let isCorrect = false;

      if (question.questionType === QuestionType.FILL_IN_THE_GAP) {
        isCorrect = yourAnswer.length > 0 && yourAnswer.toLowerCase() === expectedAnswer.toLowerCase();
      } else {
        const correctOption = (question.options || []).find((option: any) => option.isCorrect);
        const correctId = correctOption?.id ?? expectedAnswer;
        isCorrect = yourAnswer.length > 0 && yourAnswer.toLowerCase() === correctId.toLowerCase();
      }
      if (isCorrect) score++;

      let displayCorrectAnswer = expectedAnswer;
      if (question.questionType === QuestionType.MULTIPLE_CHOICE && question.options) {
        const correctOption = question.options.find(
          (option: any) => option.isCorrect || option.id.toLowerCase() === expectedAnswer.toLowerCase(),
        );
        if (correctOption) displayCorrectAnswer = `${correctOption.id.toUpperCase()}: ${correctOption.text}`;
      } else if (question.questionType === QuestionType.TRUE_FALSE) {
        displayCorrectAnswer = expectedAnswer.toLowerCase() === 'true' ? 'True' : 'False';
      }

      evaluatedAnswers.push({
        questionId,
        correct: isCorrect,
        yourAnswer,
        correctAnswer: displayCorrectAnswer,
        explanation: question.explanation,
      });
    }

    const total = questions.length;
    const percentage = total > 0 ? Math.round((score / total) * 100) : 100;
    const passed = percentage >= assessment.passMark;

    const attempt = await this.attemptModel.create({
      userId: oid(userId),
      assessmentId: assessment._id,
      courseId: assessment.courseId as any,
      lessonId: assessment.lessonId as any,
      score,
      total,
      percentage,
      passed,
      answers: evaluatedAnswers,
      submittedAt: new Date(),
    } as any);

    return {
      attemptId: (attempt as any)._id.toString(),
      score,
      total,
      percentage,
      passed,
      passMark: assessment.passMark,
      answers: evaluatedAnswers,
    };
  }

  async getStudentAttempts(assessmentId: string, userId: string) {
    const attempts = await this.attemptModel
      .find({ assessmentId: oid(assessmentId) as any, userId: oid(userId) as any })
      .sort({ createdAt: -1 })
      .exec();

    return attempts.map((attempt) => ({
      _id: attempt._id.toString(),
      assessmentId: attempt.assessmentId.toString(),
      userId: attempt.userId.toString(),
      score: attempt.score,
      total: attempt.total,
      percentage: attempt.percentage,
      passed: attempt.passed,
      submittedAt: attempt.submittedAt?.toISOString() ?? (attempt as any).createdAt?.toISOString(),
    }));
  }
}
