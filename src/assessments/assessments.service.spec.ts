import { Test, TestingModule } from '@nestjs/testing';
import { getModelToken } from '@nestjs/mongoose';
import { AssessmentsService } from './assessments.service';
import { Assessment, AssessmentType } from './assessment.schema';
import { Lesson } from '../lessons/lesson.schema';
import { PlacementQuestion, QuestionType } from '../placement-questions/placement-question.schema';
import { QuizAttempt } from './quiz-attempt.schema';
import { Types } from 'mongoose';
import { BadRequestException } from '@nestjs/common';

describe('AssessmentsService', () => {
    let service: AssessmentsService;

    const mockAssessmentId = new Types.ObjectId().toString();
    const mockLessonId = new Types.ObjectId().toString();
    const mockCourseId = new Types.ObjectId().toString();
    const mockQuestionId = new Types.ObjectId().toString();
    const mockUserId = new Types.ObjectId().toString();

    let assessmentsStore: any[] = [];
    let questionsStore: any[] = [];
    let attemptsStore: any[] = [];

    const mockAssessmentModel: any = {
        create: jest.fn().mockImplementation((doc) => {
            const created = {
                _id: new Types.ObjectId(mockAssessmentId),
                ...doc,
                questions: doc.questions || [],
            };
            assessmentsStore.push(created);
            return created;
        }),
        findById: jest.fn().mockImplementation((id) => ({
            populate: jest.fn().mockReturnThis(),
            exec: jest.fn().mockImplementation(async () => {
                const found = assessmentsStore.find((a) => a._id.toString() === id.toString());
                if (!found) return null;
                return {
                    ...found,
                    questions: found.questions.map((qId: any) =>
                        typeof qId === 'object' && qId.questionText
                            ? qId
                            : questionsStore.find((q) => q._id.toString() === qId.toString()) || qId,
                    ),
                };
            }),
        })),
        findOne: jest.fn().mockImplementation((query) => ({
            populate: jest.fn().mockReturnThis(),
            exec: jest.fn().mockImplementation(async () => {
                const found = assessmentsStore.find((a) =>
                    query.lessonId ? a.lessonId.toString() === query.lessonId.toString() : true,
                );
                return found || null;
            }),
        })),
        findByIdAndUpdate: jest.fn().mockImplementation((id, update) => ({
            populate: jest.fn().mockReturnThis(),
            exec: jest.fn().mockImplementation(async () => {
                const found = assessmentsStore.find((a) => a._id.toString() === id.toString());
                if (!found) return null;
                if (update.$set) Object.assign(found, update.$set);
                if (update.$push?.questions) found.questions.push(update.$push.questions);
                if (update.$pull?.questions) {
                    found.questions = found.questions.filter(
                        (q: any) => q.toString() !== update.$pull.questions.toString(),
                    );
                }
                return {
                    ...found,
                    questions: found.questions.map((qId: any) =>
                        typeof qId === 'object' && qId.questionText
                            ? qId
                            : questionsStore.find((q) => q._id.toString() === qId.toString()) || qId,
                    ),
                };
            }),
        })),
        findByIdAndDelete: jest.fn().mockImplementation((id) => ({
            exec: jest.fn().mockImplementation(async () => {
                assessmentsStore = assessmentsStore.filter((a) => a._id.toString() !== id.toString());
            }),
        })),
    };

    const mockLessonModel: any = {
        findByIdAndUpdate: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue({}),
        }),
    };

    const mockQuestionModel: any = {
        create: jest.fn().mockImplementation((doc) => {
            const created = {
                _id: new Types.ObjectId(),
                ...doc,
            };
            questionsStore.push(created);
            return created;
        }),
        findByIdAndDelete: jest.fn().mockImplementation((id) => ({
            exec: jest.fn().mockImplementation(async () => {
                questionsStore = questionsStore.filter((q) => q._id.toString() !== id.toString());
            }),
        })),
        deleteMany: jest.fn().mockImplementation((query) => ({
            exec: jest.fn().mockImplementation(async () => {
                if (query?._id?.$in) {
                    const idStrings = query._id.$in.map((id: any) => id.toString());
                    questionsStore = questionsStore.filter((q) => !idStrings.includes(q._id.toString()));
                }
            }),
        })),
    };

    const mockAttemptModel: any = {
        create: jest.fn().mockImplementation((doc) => {
            const created = {
                _id: new Types.ObjectId(),
                ...doc,
            };
            attemptsStore.push(created);
            return created;
        }),
        find: jest.fn().mockImplementation((query) => ({
            sort: jest.fn().mockReturnThis(),
            exec: jest.fn().mockImplementation(async () => {
                return attemptsStore.filter(
                    (a) =>
                        a.assessmentId.toString() === query.assessmentId.toString() &&
                        a.userId.toString() === query.userId.toString(),
                );
            }),
        })),
        deleteMany: jest.fn().mockReturnValue({
            exec: jest.fn().mockResolvedValue({}),
        }),
    };

    beforeEach(async () => {
        assessmentsStore = [];
        questionsStore = [];
        attemptsStore = [];

        const module: TestingModule = await Test.createTestingModule({
            providers: [
                AssessmentsService,
                { provide: getModelToken(Assessment.name), useValue: mockAssessmentModel },
                { provide: getModelToken(Lesson.name), useValue: mockLessonModel },
                { provide: getModelToken(PlacementQuestion.name), useValue: mockQuestionModel },
                { provide: getModelToken(QuizAttempt.name), useValue: mockAttemptModel },
            ],
        }).compile();

        service = module.get<AssessmentsService>(AssessmentsService);
    });

    it('should create an assessment and link to lesson', async () => {
        const assessment = await service.create(mockLessonId, mockCourseId, {
            type: AssessmentType.QUIZ,
            title: 'Intro Quiz',
            passMark: 80,
            isRequired: true,
        });

        expect(assessment).toBeDefined();
        expect(assessment.title).toBe('Intro Quiz');
        expect(mockLessonModel.findByIdAndUpdate).toHaveBeenCalledWith(
            mockLessonId,
            { $set: { assessmentId: assessment._id } },
        );
    });

    it('should create a multiple_choice question on an assessment', async () => {
        const assessment = await service.create(mockLessonId, mockCourseId, {
            type: AssessmentType.QUIZ,
            title: 'Quiz 1',
            passMark: 70,
        });

        const updated = await service.createQuestion(assessment._id.toString(), {
            questionText: 'What is Next.js?',
            questionType: 'multiple_choice',
            options: [
                { id: 'a', text: 'React framework' },
                { id: 'b', text: 'Database' },
            ],
            correctAnswer: 'a',
            explanation: 'Next.js is a React framework.',
        });

        expect(updated.questions.length).toBe(1);
        expect(questionsStore.length).toBe(1);
        expect(questionsStore[0].options[0].isCorrect).toBe(true);
        expect(questionsStore[0].options[1].isCorrect).toBe(false);
    });

    it('should create a true_false question on an assessment', async () => {
        const assessment = await service.create(mockLessonId, mockCourseId, {
            type: AssessmentType.QUIZ,
            title: 'Quiz TF',
            passMark: 80,
        });

        await service.createQuestion(assessment._id.toString(), {
            questionText: 'TypeScript has types.',
            questionType: 'true_false',
            correctAnswer: 'true',
        });

        expect(questionsStore[0].questionType).toBe(QuestionType.TRUE_FALSE);
        expect(questionsStore[0].options[0].isCorrect).toBe(true);
        expect(questionsStore[0].options[1].isCorrect).toBe(false);
    });

    it('should return sanitized quiz data for student (no secret answers or explanations)', async () => {
        const assessment = await service.create(mockLessonId, mockCourseId, {
            type: AssessmentType.QUIZ,
            title: 'Student Quiz',
            passMark: 80,
            instructions: 'Answer carefully',
        });

        await service.createQuestion(assessment._id.toString(), {
            questionText: 'Secret question',
            questionType: 'multiple_choice',
            options: [
                { id: 'a', text: 'Secret 1' },
                { id: 'b', text: 'Secret 2' },
            ],
            correctAnswer: 'a',
            explanation: 'Secret explanation',
        });

        const studentView = await service.getStudentQuiz(assessment._id.toString());
        expect(studentView.title).toBe('Student Quiz');
        expect(studentView.questions.length).toBe(1);
        const q = studentView.questions[0] as any;
        expect(q.questionText).toBe('Secret question');
        // Verify secrets are NOT exposed
        expect(q.correctAnswer).toBeUndefined();
        expect(q.explanation).toBeUndefined();
        expect(q.options[0].isCorrect).toBeUndefined();
    });

    it('should grade quiz submission correctly and record attempt', async () => {
        const assessment = await service.create(mockLessonId, mockCourseId, {
            type: AssessmentType.QUIZ,
            title: 'Grading Test',
            passMark: 50,
        });

        await service.createQuestion(assessment._id.toString(), {
            questionText: 'Question 1',
            questionType: 'multiple_choice',
            options: [
                { id: 'a', text: 'Ans A' },
                { id: 'b', text: 'Ans B' },
            ],
            correctAnswer: 'a',
        });

        await service.createQuestion(assessment._id.toString(), {
            questionText: 'Question 2',
            questionType: 'fill_in_the_gap',
            correctAnswer: 'python',
        });

        const q1Id = questionsStore[0]._id.toString();
        const q2Id = questionsStore[1]._id.toString();

        // Submit: Q1 correct, Q2 wrong
        const result = await service.submitQuiz(assessment._id.toString(), mockUserId, [
            { questionId: q1Id, answer: 'a' },
            { questionId: q2Id, answer: 'java' },
        ]);

        expect(result.score).toBe(1);
        expect(result.total).toBe(2);
        expect(result.percentage).toBe(50);
        expect(result.passed).toBe(true); // 50% >= 50 passMark
        expect(result.answers[0].correct).toBe(true);
        expect(result.answers[1].correct).toBe(false);

        // Check attempt stored
        expect(attemptsStore.length).toBe(1);
        expect(attemptsStore[0].passed).toBe(true);

        // Check attempts retrieval
        const attempts = await service.getStudentAttempts(assessment._id.toString(), mockUserId);
        expect(attempts.length).toBe(1);
        expect(attempts[0].percentage).toBe(50);
    });

    it('should prevent removing last question if isRequired is true', async () => {
        const assessment = await service.create(mockLessonId, mockCourseId, {
            type: AssessmentType.QUIZ,
            title: 'Required Quiz',
            passMark: 80,
            isRequired: true,
        });

        await service.createQuestion(assessment._id.toString(), {
            questionText: 'Only Question',
            questionType: 'fill_in_the_gap',
            correctAnswer: 'only',
        });

        const qId = questionsStore[0]._id.toString();

        await expect(
            service.removeQuestion(assessment._id.toString(), qId),
        ).rejects.toThrow(BadRequestException);
    });
});
