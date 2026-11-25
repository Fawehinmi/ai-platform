import {
    BadRequestException,
    Injectable,
    NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Assessment, AssessmentDocument } from './assessment.schema';
import { Lesson } from '../lessons/lesson.schema';
import {
    PlacementQuestion,
    PlacementQuestionDocument,
    QuestionType,
} from '../placement-questions/placement-question.schema';
import { QuizAttempt, QuizAttemptDocument } from './quiz-attempt.schema';
import {
    CreateAssessmentDto,
    UpdateAssessmentDto,
    CreateQuizQuestionDto,
} from './assessments.dto';

@Injectable()
export class AssessmentsService {
    constructor(
        @InjectModel(Assessment.name)
        private readonly assessmentModel: Model<AssessmentDocument>,
        @InjectModel(Lesson.name) private readonly lessonModel: Model<any>,
        @InjectModel(PlacementQuestion.name)
        private readonly questionModel: Model<PlacementQuestionDocument>,
        @InjectModel(QuizAttempt.name)
        private readonly attemptModel: Model<QuizAttemptDocument>,
    ) { }

    // ── ADMIN METHODS ─────────────────────────────────────────────────────────

    async create(
        lessonId: string,
        courseId: string,
        dto: CreateAssessmentDto,
    ): Promise<AssessmentDocument> {
        const assessment = await this.assessmentModel.create({
            ...dto,
            lessonId: new Types.ObjectId(lessonId) as any,
            courseId: new Types.ObjectId(courseId) as any,
        });

        // Set assessmentId on the lesson
        await this.lessonModel
            .findByIdAndUpdate(lessonId, { $set: { assessmentId: assessment._id } })
            .exec();

        return assessment;
    }

    async findByLesson(lessonId: string): Promise<AssessmentDocument | null> {
        return this.assessmentModel
            .findOne({ lessonId: new Types.ObjectId(lessonId) as any })
            .populate('questions')
            .exec();
    }

    async findOne(id: string): Promise<AssessmentDocument> {
        const assessment = await this.assessmentModel
            .findById(id)
            .populate('questions')
            .exec();
        if (!assessment) throw new NotFoundException(`Assessment ${id} not found`);
        return assessment;
    }

    async update(id: string, dto: UpdateAssessmentDto): Promise<AssessmentDocument> {
        const existing = await this.assessmentModel.findById(id).exec();
        if (!existing) throw new NotFoundException(`Assessment ${id} not found`);

        // Validate isRequired: cannot be true with zero questions
        const willBeRequired = dto.isRequired ?? existing.isRequired;
        if (willBeRequired && existing.questions.length === 0) {
            throw new BadRequestException(
                'Cannot set isRequired to true when there are no questions',
            );
        }

        const updated = await this.assessmentModel
            .findByIdAndUpdate(id, { $set: dto }, { new: true, runValidators: true })
            .populate('questions')
            .exec();
        return updated!;
    }

    async remove(id: string): Promise<void> {
        const assessment = await this.assessmentModel.findById(id).exec();
        if (!assessment) throw new NotFoundException(`Assessment ${id} not found`);

        // Clean up linked questions
        if (assessment.questions?.length > 0) {
            await this.questionModel.deleteMany({ _id: { $in: assessment.questions as any } } as any).exec();
        }

        // Clean up attempts
        await this.attemptModel.deleteMany({ assessmentId: new Types.ObjectId(id) as any }).exec();

        // Unset assessmentId on the linked lesson
        await this.lessonModel
            .findByIdAndUpdate(assessment.lessonId, { $unset: { assessmentId: '' } })
            .exec();

        await this.assessmentModel.findByIdAndDelete(id).exec();
    }

    async addQuestions(id: string, questionIds: string[]): Promise<AssessmentDocument> {
        const assessment = await this.assessmentModel.findById(id).exec();
        if (!assessment) throw new NotFoundException(`Assessment ${id} not found`);

        const objectIds = questionIds.map((qId) => new Types.ObjectId(qId));

        const updated = await this.assessmentModel
            .findByIdAndUpdate(
                id,
                { $addToSet: { questions: { $each: objectIds as any } } },
                { new: true },
            )
            .populate('questions')
            .exec();
        return updated!;
    }

    async createQuestion(
        assessmentId: string,
        dto: CreateQuizQuestionDto,
    ): Promise<AssessmentDocument> {
        const assessment = await this.assessmentModel.findById(assessmentId).exec();
        if (!assessment) throw new NotFoundException(`Assessment ${assessmentId} not found`);

        let options: { id: string; text: string; isCorrect: boolean }[] = [];
        const normalizedAnswer = (dto.correctAnswer ?? '').trim();

        if (dto.questionType === 'multiple_choice' && dto.options) {
            options = dto.options.map((opt) => ({
                id: opt.id,
                text: opt.text,
                isCorrect: opt.id.toLowerCase() === normalizedAnswer.toLowerCase(),
            }));
        } else if (dto.questionType === 'true_false') {
            options = [
                { id: 'true', text: 'True', isCorrect: normalizedAnswer.toLowerCase() === 'true' },
                { id: 'false', text: 'False', isCorrect: normalizedAnswer.toLowerCase() === 'false' },
            ];
        }

        let qType: QuestionType;
        if (dto.questionType === 'true_false') {
            qType = QuestionType.TRUE_FALSE;
        } else if (dto.questionType === 'fill_in_the_gap') {
            qType = QuestionType.FILL_IN_THE_GAP;
        } else {
            qType = QuestionType.MULTIPLE_CHOICE;
        }

        const question = await this.questionModel.create({
            questionText: dto.questionText.trim(),
            questionType: qType,
            options,
            correctAnswer: normalizedAnswer,
            explanation: dto.explanation?.trim() || undefined,
            assessmentId: new Types.ObjectId(assessmentId) as any,
            isActive: true,
        });

        const updated = await this.assessmentModel
            .findByIdAndUpdate(
                assessmentId,
                { $push: { questions: question._id } },
                { new: true },
            )
            .populate('questions')
            .exec();

        return updated!;
    }

    async removeQuestion(assessmentId: string, questionId: string): Promise<AssessmentDocument> {
        const assessment = await this.assessmentModel.findById(assessmentId).exec();
        if (!assessment) throw new NotFoundException(`Assessment ${assessmentId} not found`);

        // Cannot remove question if isRequired and it would leave 0 questions
        const currentCount = assessment.questions.length;
        if (assessment.isRequired && currentCount <= 1) {
            throw new BadRequestException(
                'Cannot remove the last question from a required assessment',
            );
        }

        await this.questionModel.findByIdAndDelete(questionId).exec();

        const updated = await this.assessmentModel
            .findByIdAndUpdate(
                assessmentId,
                { $pull: { questions: new Types.ObjectId(questionId) as any } },
                { new: true },
            )
            .populate('questions')
            .exec();
        return updated!;
    }

    // ── STUDENT METHODS ───────────────────────────────────────────────────────

    async getStudentQuiz(assessmentId: string) {
        const assessment = await this.assessmentModel
            .findById(assessmentId)
            .populate('questions')
            .exec();

        if (!assessment) {
            throw new NotFoundException(`Quiz ${assessmentId} not found`);
        }

        const sanitizedQuestions = (assessment.questions as any[]).map((q) => ({
            _id: q._id.toString(),
            questionText: q.questionText,
            questionType: q.questionType,
            options: (q.options || []).map((opt: any) => ({
                id: opt.id,
                text: opt.text,
            })),
        }));

        return {
            _id: assessment._id.toString(),
            lessonId: assessment.lessonId?.toString(),
            courseId: assessment.courseId?.toString(),
            title: assessment.title,
            instructions: assessment.instructions,
            passMark: assessment.passMark,
            isRequired: assessment.isRequired,
            questions: sanitizedQuestions,
        };
    }

    async submitQuiz(
        assessmentId: string,
        userId: string,
        submittedAnswers: { questionId: string; answer: string }[],
    ) {
        const assessment = await this.assessmentModel
            .findById(assessmentId)
            .populate('questions')
            .exec();

        if (!assessment) {
            throw new NotFoundException(`Quiz ${assessmentId} not found`);
        }

        const questions = (assessment.questions as any[]) || [];
        const answerMap = new Map<string, string>();
        for (const item of submittedAnswers || []) {
            if (item && item.questionId) {
                answerMap.set(item.questionId.toString(), item.answer ?? '');
            }
        }

        let score = 0;
        const total = questions.length;
        const evaluatedAnswers: {
            questionId: string;
            correct: boolean;
            yourAnswer: string;
            correctAnswer: string;
            explanation?: string;
        }[] = [];

        for (const q of questions) {
            const qIdStr = q._id.toString();
            const yourAnswer = (answerMap.get(qIdStr) ?? '').trim();
            let isCorrect = false;

            const expectedAnswer = (q.correctAnswer ?? '').trim();

            if (q.questionType === QuestionType.FILL_IN_THE_GAP) {
                isCorrect =
                    yourAnswer.length > 0 &&
                    yourAnswer.toLowerCase() === expectedAnswer.toLowerCase();
            } else {
                // multiple_choice or true_false
                // Check against correctAnswer or option marked isCorrect
                const matchingOption = (q.options || []).find((opt: any) => opt.isCorrect);
                const correctOptionId = matchingOption?.id ?? expectedAnswer;

                isCorrect =
                    yourAnswer.length > 0 &&
                    yourAnswer.toLowerCase() === correctOptionId.toLowerCase();
            }

            if (isCorrect) {
                score++;
            }

            // Find display correct answer for student review
            let displayCorrectAnswer = expectedAnswer;
            if (q.questionType === QuestionType.MULTIPLE_CHOICE && q.options) {
                const correctOpt = q.options.find(
                    (opt: any) =>
                        opt.isCorrect ||
                        opt.id.toLowerCase() === expectedAnswer.toLowerCase(),
                );
                if (correctOpt) {
                    displayCorrectAnswer = `${correctOpt.id.toUpperCase()}: ${correctOpt.text}`;
                }
            } else if (q.questionType === QuestionType.TRUE_FALSE) {
                displayCorrectAnswer =
                    expectedAnswer.toLowerCase() === 'true' ? 'True' : 'False';
            }

            evaluatedAnswers.push({
                questionId: qIdStr,
                correct: isCorrect,
                yourAnswer,
                correctAnswer: displayCorrectAnswer,
                explanation: q.explanation,
            });
        }

        const percentage = total > 0 ? Math.round((score / total) * 100) : 100;
        const passed = percentage >= assessment.passMark;

        const attempt = await this.attemptModel.create({
            userId: new Types.ObjectId(userId) as any,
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
            .find({
                assessmentId: new Types.ObjectId(assessmentId) as any,
                userId: new Types.ObjectId(userId) as any,
            })
            .sort({ createdAt: -1 })
            .exec();

        return attempts.map((a) => ({
            _id: a._id.toString(),
            assessmentId: a.assessmentId.toString(),
            userId: a.userId.toString(),
            score: a.score,
            total: a.total,
            percentage: a.percentage,
            passed: a.passed,
            submittedAt: a.submittedAt?.toISOString() ?? (a as any).createdAt?.toISOString(),
        }));
    }
}
