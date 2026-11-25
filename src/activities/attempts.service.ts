import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomInt } from 'crypto';
import { Model, Types } from 'mongoose';
import { CourseAccessService } from '../access/course-access.service';
import { AuthUser } from '../auth/auth-user';
import { LearnerAccessService } from '../learner-access/learner-access.service';
import { hasAnyRole, UserRole } from '../users/roles';
import { User } from '../users/users.schema';
import { activityDates } from './activity-schedule';
import { ActivityAttempt, ActivityAttemptDocument, AttemptStatus } from './activity-attempt.schema';
import { Activity, ActivityDocument, QUESTION_KINDS, QuestionKind, RevealPolicy } from './activity.schema';
import { AnswerDto, MarkAttemptDto } from './attempts.dto';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(id);
const STAFF_ROLES = [UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR];
const GRACE_MS = 30_000;

const round2 = (value: number) => Math.round(value * 100) / 100;
const norm = (value: unknown) => (typeof value === 'string' ? value.trim().toLowerCase().replace(/\s+/g, ' ') : '');

interface LearnerContext {
  activity: ActivityDocument;
  opensAt: Date | null;
  dueAt: Date | null;
  staff: boolean;
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

@Injectable()
export class AttemptsService {
  constructor(
    @InjectModel(Activity.name) private readonly activityModel: Model<ActivityDocument>,
    @InjectModel(ActivityAttempt.name) private readonly attemptModel: Model<ActivityAttemptDocument>,
    @InjectModel(User.name) private readonly userModel: Model<any>,
    private readonly learnerAccess: LearnerAccessService,
    private readonly access: CourseAccessService,
  ) {}

  // ---------------------------------------------------------------- Learners

  /** An activity as the learner sees it, with their attempts and whether they can start */
  async detail(userId: string, roles: readonly string[] | undefined, activityId: string) {
    const context = await this.learnerContext(userId, roles, activityId);
    const { activity, opensAt, dueAt } = context;

    let attempts = await this.attemptModel.find({ activityId: activity._id, userId: oid(userId) }).sort({ attemptNumber: 1 }).exec();
    for (const attempt of attempts) {
      if (this.isExpired(attempt)) await this.finish(attempt, activity, true);
    }
    attempts = await this.attemptModel.find({ activityId: activity._id, userId: oid(userId) }).sort({ attemptNumber: 1 }).exec();

    const inProgress = attempts.find((attempt) => attempt.status === AttemptStatus.IN_PROGRESS) ?? null;
    const attemptsLeft = activity.maxAttempts ? Math.max(0, activity.maxAttempts - attempts.length) : null;
    const now = new Date();

    let reason: 'not_open' | 'closed' | 'no_attempts' | 'not_questions' | null = null;
    if (!QUESTION_KINDS.includes(activity.kind)) reason = 'not_questions';
    else if (opensAt && now < opensAt) reason = 'not_open';
    else if (dueAt && now > dueAt) reason = 'closed';
    else if (attemptsLeft === 0 && !inProgress) reason = 'no_attempts';

    const visible = attempts.filter((attempt) => this.scoreVisible(attempt));
    return {
      activity: this.learnerSafe(activity),
      opensAt,
      dueAt,
      attempts: attempts.map((attempt) => this.summary(attempt)),
      attemptsLeft,
      inProgressAttemptId: inProgress?._id.toString() ?? null,
      canStart: reason === null,
      reason,
      bestPercent: visible.length ? Math.max(...visible.map((attempt) => attempt.percent)) : null,
      passed: visible.some((attempt) => attempt.passed === true),
    };
  }

  async start(userId: string, roles: readonly string[] | undefined, activityId: string) {
    const info = await this.detail(userId, roles, activityId);
    if (info.inProgressAttemptId) return { attemptId: info.inProgressAttemptId };
    if (!info.canStart) {
      const messages = {
        not_open: 'This activity has not opened yet.',
        closed: 'This activity is closed. The due date has passed.',
        no_attempts: "You've used all your attempts.",
        not_questions: 'This activity is handed in as a submission, not taken in the browser.',
      };
      throw new BadRequestException(messages[info.reason!]);
    }

    const { activity, dueAt } = await this.learnerContext(userId, roles, activityId);
    const now = new Date();
    let deadlineAt: Date | null = activity.timeLimitMinutes ? new Date(now.getTime() + activity.timeLimitMinutes * 60_000) : null;
    if (dueAt && dueAt > now && (!deadlineAt || dueAt < deadlineAt)) deadlineAt = dueAt;

    const questionIds = activity.questions.map((question) => question._id);
    try {
      const attempt = await this.attemptModel.create({
        activityId: activity._id,
        courseId: activity.courseId,
        userId: oid(userId),
        attemptNumber: info.attempts.length + 1,
        status: AttemptStatus.IN_PROGRESS,
        startedAt: now,
        deadlineAt,
        questionOrder: activity.shuffleQuestions ? shuffle(questionIds) : questionIds,
        answers: [],
        maxScore: activity.maxPoints,
      });
      return { attemptId: attempt._id.toString() };
    } catch (error) {
      if ((error as { code?: number }).code === 11000) {
        const existing = await this.attemptModel
          .findOne({ activityId: activity._id, userId: oid(userId), status: AttemptStatus.IN_PROGRESS })
          .exec();
        if (existing) return { attemptId: existing._id.toString() };
      }
      throw error;
    }
  }

  /** The attempt with its questions (no answers revealed unless allowed) and saved answers */
  async getAttempt(userId: string, roles: readonly string[] | undefined, attemptId: string) {
    const attempt = await this.ownAttempt(userId, attemptId);
    const { activity, dueAt } = await this.learnerContext(userId, roles, attempt.activityId.toString());
    if (this.isExpired(attempt)) await this.finish(attempt, activity, true);
    return this.attemptView(attempt, activity, dueAt, userId);
  }

  async saveAnswers(userId: string, roles: readonly string[] | undefined, attemptId: string, answers: AnswerDto[]) {
    const attempt = await this.ownAttempt(userId, attemptId);
    const { activity } = await this.learnerContext(userId, roles, attempt.activityId.toString());
    if (attempt.status !== AttemptStatus.IN_PROGRESS) throw new BadRequestException('This attempt has already been handed in.');
    if (this.isExpired(attempt)) {
      await this.finish(attempt, activity, true);
      throw new BadRequestException('Time is up. Your saved answers were handed in.');
    }
    this.mergeAnswers(attempt, activity, answers);
    await attempt.save();
    return { savedAt: new Date(), remainingSeconds: this.remainingSeconds(attempt) };
  }

  async submit(userId: string, roles: readonly string[] | undefined, attemptId: string, answers?: AnswerDto[]) {
    const attempt = await this.ownAttempt(userId, attemptId);
    const { activity, dueAt } = await this.learnerContext(userId, roles, attempt.activityId.toString());
    if (attempt.status === AttemptStatus.IN_PROGRESS) {
      const expired = this.isExpired(attempt);
      if (answers && !expired) this.mergeAnswers(attempt, activity, answers);
      await this.finish(attempt, activity, expired);
    }
    return this.attemptView(attempt, activity, dueAt, userId);
  }

  // ---------------------------------------------------------------- Staff

  async listForStaff(user: AuthUser, activityId: string, onlyNeedsMarking = false) {
    const activity = await this.staffActivity(user, activityId);
    const filter: Record<string, unknown> = { activityId: activity._id, status: { $ne: AttemptStatus.IN_PROGRESS } };
    if (onlyNeedsMarking) filter.needsMarking = true;
    const attempts = await this.attemptModel
      .find(filter as any)
      .select('-answers -questionOrder')
      .populate('userId', 'firstName lastName email studentId')
      .sort({ submittedAt: 1 })
      .lean()
      .exec();
    return { activity: { _id: activity._id, title: activity.title, kind: activity.kind, maxPoints: activity.maxPoints, holdGrades: activity.holdGrades }, attempts };
  }

  /** The full attempt with correct answers, for marking */
  async getForStaff(user: AuthUser, attemptId: string) {
    const attempt = await this.attemptModel.findById(attemptId).exec();
    if (!attempt) throw new NotFoundException('This attempt does not exist.');
    const activity = await this.staffActivity(user, attempt.activityId.toString());
    const learner = await this.userModel.findById(attempt.userId).select('firstName lastName email studentId').lean().exec();
    const answers = new Map(attempt.answers.map((answer) => [answer.questionId.toString(), answer]));

    return {
      attempt: this.summary(attempt, true),
      learner,
      activity: { _id: activity._id, title: activity.title, kind: activity.kind, maxPoints: activity.maxPoints, passPercent: activity.passPercent },
      questions: this.ordered(attempt, activity).map((question) => {
        const answer = answers.get(question._id.toString());
        return {
          ...question,
          answer: answer?.value ?? null,
          autoPoints: answer?.autoPoints ?? null,
          manualPoints: answer?.manualPoints ?? null,
          correct: answer?.correct ?? null,
          feedback: answer?.feedback ?? '',
          needsMarking: (answer?.autoPoints ?? null) === null && (answer?.manualPoints ?? null) === null,
        };
      }),
    };
  }

  async mark(user: AuthUser, attemptId: string, dto: MarkAttemptDto) {
    const attempt = await this.attemptModel.findById(attemptId).exec();
    if (!attempt) throw new NotFoundException('This attempt does not exist.');
    if (attempt.status === AttemptStatus.IN_PROGRESS) throw new BadRequestException("This attempt hasn't been handed in yet.");
    const activity = await this.staffActivity(user, attempt.activityId.toString());
    const questions = new Map(activity.questions.map((question) => [question._id.toString(), question]));

    for (const mark of dto.marks) {
      const question = questions.get(mark.questionId);
      if (!question) throw new BadRequestException('One of the marks is for a question that is not in this activity.');
      if (mark.points > question.points) throw new BadRequestException(`A question worth ${question.points} points can't get ${mark.points}.`);
      let answer = attempt.answers.find((item) => item.questionId.toString() === mark.questionId);
      if (!answer) {
        attempt.answers.push({ questionId: oid(mark.questionId), value: null, autoPoints: null, manualPoints: null, correct: null, feedback: '' });
        answer = attempt.answers[attempt.answers.length - 1];
      }
      answer.manualPoints = round2(mark.points);
      if (mark.feedback !== undefined) answer.feedback = mark.feedback.trim();
    }
    attempt.markModified('answers');
    this.recompute(attempt, activity);
    attempt.status = attempt.needsMarking ? AttemptStatus.SUBMITTED : AttemptStatus.GRADED;
    attempt.gradedBy = oid(user.sub);
    attempt.gradedAt = new Date();
    attempt.released = !attempt.needsMarking && !activity.holdGrades;
    await attempt.save();
    return this.getForStaff(user, attemptId);
  }

  /** Shows every finished, fully marked attempt's score to learners */
  async release(user: AuthUser, activityId: string) {
    const activity = await this.staffActivity(user, activityId);
    const result = await this.attemptModel
      .updateMany({ activityId: activity._id, status: AttemptStatus.GRADED, released: false }, { $set: { released: true } })
      .exec();
    return { released: result.modifiedCount };
  }

  // ---------------------------------------------------------------- Marking

  /** Automatic mark for one answer. Null points means staff must mark it. */
  private markAnswer(question: Activity['questions'][number], value: unknown): { autoPoints: number | null; correct: boolean | null } {
    const empty = value === null || value === undefined || (typeof value === 'string' && !value.trim()) || (Array.isArray(value) && value.length === 0);
    if (empty) return { autoPoints: 0, correct: false };

    switch (question.type) {
      case QuestionKind.SINGLE_CHOICE:
      case QuestionKind.TRUE_FALSE: {
        const correct = question.options.find((option) => option.isCorrect)?.id;
        const right = typeof value === 'string' && value === correct;
        return { autoPoints: right ? question.points : 0, correct: right };
      }
      case QuestionKind.MULTIPLE_CHOICE: {
        const picked = new Set(Array.isArray(value) ? value.map(String) : []);
        const correctIds = question.options.filter((option) => option.isCorrect).map((option) => option.id);
        const right = correctIds.filter((id) => picked.has(id)).length;
        const wrong = [...picked].filter((id) => !correctIds.includes(id)).length;
        const share = correctIds.length ? Math.max(0, (right - wrong) / correctIds.length) : 0;
        return { autoPoints: round2(question.points * share), correct: share === 1 };
      }
      case QuestionKind.FILL_GAP: {
        const right = question.acceptedAnswers.some((answer) => norm(answer) === norm(value));
        return { autoPoints: right ? question.points : 0, correct: right };
      }
      case QuestionKind.SHORT_ANSWER: {
        if (question.acceptedAnswers.some((answer) => norm(answer) === norm(value))) return { autoPoints: question.points, correct: true };
        if (question.keywords.length) {
          const text = norm(value);
          const found = question.keywords.filter((keyword) => text.includes(keyword.toLowerCase())).length;
          const share = found / question.keywords.length;
          return { autoPoints: round2(question.points * share), correct: share === 1 };
        }
        if (question.acceptedAnswers.length) return { autoPoints: 0, correct: false };
        return { autoPoints: null, correct: null };
      }
      default:
        return { autoPoints: null, correct: null };
    }
  }

  /** Hands in an attempt and marks what can be marked automatically */
  private async finish(attempt: ActivityAttemptDocument, activity: ActivityDocument, auto: boolean) {
    if (attempt.status !== AttemptStatus.IN_PROGRESS) return;
    const saved = new Map(attempt.answers.map((answer) => [answer.questionId.toString(), answer]));
    attempt.answers = this.ordered(attempt, activity).map((question) => {
      const value = saved.get(question._id.toString())?.value ?? null;
      return { questionId: question._id, value, ...this.markAnswer(question, value), manualPoints: null, feedback: '' };
    }) as any;
    this.recompute(attempt, activity);
    attempt.status = attempt.needsMarking ? AttemptStatus.SUBMITTED : AttemptStatus.GRADED;
    attempt.released = !attempt.needsMarking && !activity.holdGrades;
    attempt.submittedAt = auto && attempt.deadlineAt ? attempt.deadlineAt : new Date();
    attempt.autoSubmitted = auto;
    await attempt.save();
  }

  private recompute(attempt: ActivityAttemptDocument, activity: ActivityDocument) {
    const answers = new Map(attempt.answers.map((answer) => [answer.questionId.toString(), answer]));
    let score = 0;
    let needs = false;
    for (const question of activity.questions) {
      const answer = answers.get(question._id.toString());
      const points = answer?.manualPoints ?? answer?.autoPoints ?? null;
      if (points === null) needs = true;
      else score += points;
    }
    attempt.score = round2(score);
    attempt.maxScore = activity.maxPoints;
    attempt.percent = activity.maxPoints ? Math.round((score / activity.maxPoints) * 100) : 0;
    attempt.needsMarking = needs;
    attempt.passed = needs ? null : attempt.percent >= activity.passPercent;
  }

  // ---------------------------------------------------------------- Helpers

  private async learnerContext(userId: string, roles: readonly string[] | undefined, activityId: string): Promise<LearnerContext> {
    const activity = await this.activityModel.findById(activityId).exec();
    const staff = hasAnyRole(roles, STAFF_ROLES);
    if (!activity || (!activity.isPublished && !staff)) throw new NotFoundException('This activity is not available.');
    if (!staff && !(await this.learnerAccess.check(userId, activity.courseId.toString())).allowed) {
      throw new ForbiddenException('Enroll in this course to take its activities.');
    }
    const cohortStart = staff ? null : await this.learnerAccess.cohortStartFor(userId, activity.courseId.toString());
    return { activity, ...activityDates(activity, cohortStart), staff };
  }

  private async staffActivity(user: AuthUser, activityId: string): Promise<ActivityDocument> {
    const activity = await this.activityModel.findById(activityId).exec();
    if (!activity) throw new NotFoundException('This activity does not exist.');
    await this.access.assertCourse(user, activity.courseId.toString());
    return activity;
  }

  private async ownAttempt(userId: string, attemptId: string): Promise<ActivityAttemptDocument> {
    const attempt = await this.attemptModel.findById(attemptId).exec();
    if (!attempt || attempt.userId.toString() !== userId) throw new NotFoundException('This attempt does not exist.');
    return attempt;
  }

  private isExpired(attempt: ActivityAttemptDocument): boolean {
    return attempt.status === AttemptStatus.IN_PROGRESS && Boolean(attempt.deadlineAt) && Date.now() > attempt.deadlineAt!.getTime() + GRACE_MS;
  }

  private remainingSeconds(attempt: ActivityAttemptDocument): number | null {
    if (!attempt.deadlineAt || attempt.status !== AttemptStatus.IN_PROGRESS) return null;
    return Math.max(0, Math.floor((attempt.deadlineAt.getTime() - Date.now()) / 1000));
  }

  private mergeAnswers(attempt: ActivityAttemptDocument, activity: ActivityDocument, answers: AnswerDto[]) {
    const questions = new Map(activity.questions.map((question) => [question._id.toString(), question]));
    for (const item of answers) {
      const question = questions.get(item.questionId);
      if (!question) continue;
      let value: string | string[] | null = null;
      if (question.type === QuestionKind.MULTIPLE_CHOICE) {
        value = Array.isArray(item.value) ? item.value.map(String).slice(0, 10) : [];
      } else if (typeof item.value === 'string') {
        value = item.value.slice(0, question.type === QuestionKind.LONG_ANSWER ? 20000 : 1000);
      }
      const existing = attempt.answers.find((answer) => answer.questionId.toString() === item.questionId);
      if (existing) existing.value = value;
      else attempt.answers.push({ questionId: question._id, value, autoPoints: null, manualPoints: null, correct: null, feedback: '' });
    }
    attempt.markModified('answers');
  }

  private ordered(attempt: ActivityAttemptDocument, activity: ActivityDocument) {
    const byId = new Map(activity.questions.map((question) => [question._id.toString(), question]));
    const ordered = attempt.questionOrder.map((id) => byId.get(id.toString())).filter(Boolean) as Activity['questions'];
    // Questions added after the attempt started go at the end
    for (const question of activity.questions) if (!ordered.includes(question)) ordered.push(question);
    return ordered.map((question: any) => (typeof question.toObject === 'function' ? question.toObject() : question));
  }

  private scoreVisible(attempt: ActivityAttemptDocument): boolean {
    return attempt.status !== AttemptStatus.IN_PROGRESS && attempt.released;
  }

  private summary(attempt: ActivityAttemptDocument, staff = false) {
    const visible = staff || this.scoreVisible(attempt);
    return {
      _id: attempt._id.toString(),
      attemptNumber: attempt.attemptNumber,
      status: attempt.status,
      startedAt: attempt.startedAt,
      submittedAt: attempt.submittedAt ?? null,
      autoSubmitted: attempt.autoSubmitted,
      needsMarking: attempt.needsMarking,
      released: attempt.released,
      score: visible ? attempt.score : null,
      maxScore: attempt.maxScore,
      percent: visible ? attempt.percent : null,
      passed: visible ? attempt.passed : null,
    };
  }

  private learnerSafe(activity: ActivityDocument) {
    return {
      _id: activity._id.toString(),
      courseId: activity.courseId.toString(),
      sectionId: activity.sectionId.toString(),
      lessonId: activity.lessonId?.toString() ?? null,
      title: activity.title,
      instructions: activity.instructions,
      kind: activity.kind,
      category: activity.category,
      maxPoints: activity.maxPoints,
      passPercent: activity.passPercent,
      timeLimitMinutes: activity.timeLimitMinutes ?? null,
      maxAttempts: activity.maxAttempts,
      revealAnswers: activity.revealAnswers,
      isRequired: activity.isRequired,
      questionCount: activity.questions.length,
    };
  }

  private async attemptView(attempt: ActivityAttemptDocument, activity: ActivityDocument, dueAt: Date | null, userId: string) {
    const used = await this.attemptModel.countDocuments({ activityId: activity._id, userId: oid(userId) }).exec();
    const attemptsLeft = activity.maxAttempts ? Math.max(0, activity.maxAttempts - used) : null;
    const finished = attempt.status !== AttemptStatus.IN_PROGRESS;
    const reveal =
      finished &&
      (activity.revealAnswers === RevealPolicy.AFTER_SUBMIT ||
        (activity.revealAnswers === RevealPolicy.AFTER_CLOSE && (dueAt ? Date.now() > dueAt.getTime() : attemptsLeft === 0)));
    const showScore = this.scoreVisible(attempt);
    const answers = new Map(attempt.answers.map((answer) => [answer.questionId.toString(), answer]));

    return {
      activity: this.learnerSafe(activity),
      attempt: this.summary(attempt),
      remainingSeconds: this.remainingSeconds(attempt),
      deadlineAt: attempt.deadlineAt ?? null,
      answersRevealed: reveal,
      questions: this.ordered(attempt, activity).map((question: any) => {
        const answer = answers.get(question._id.toString());
        return {
          _id: question._id.toString(),
          type: question.type,
          text: question.text,
          points: question.points,
          options: (question.options ?? []).map((option: any) => ({
            id: option.id,
            text: option.text,
            ...(reveal ? { isCorrect: option.isCorrect } : {}),
          })),
          answer: answer?.value ?? null,
          ...(finished && showScore
            ? { pointsAwarded: answer?.manualPoints ?? answer?.autoPoints ?? null, correct: answer?.correct ?? null, feedback: answer?.feedback ?? '' }
            : {}),
          ...(reveal ? { acceptedAnswers: question.acceptedAnswers ?? [], explanation: question.explanation ?? '' } : {}),
        };
      }),
    };
  }
}
