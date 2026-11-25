import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CourseAccessService } from '../access/course-access.service';
import { AuthUser } from '../auth/auth-user';
import { Course } from '../courses/course.schema';
import { LearnerAccessService } from '../learner-access/learner-access.service';
import { Lesson } from '../lessons/lesson.schema';
import { Section } from '../sections/section.schema';
import { SettingsService } from '../settings/settings.service';
import { hasAnyRole, UserRole } from '../users/roles';
import { activityDates } from './activity-schedule';
import {
  Activity,
  ActivityDocument,
  ActivityKind,
  defaultCategory,
  QUESTION_KINDS,
  QuestionKind,
  RevealPolicy,
  SUBMISSION_KINDS,
} from './activity.schema';
import { CourseGradingDto, CreateActivityDto, QuestionDto, RubricDto, UpdateActivityDto } from './activities.dto';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(id);
const STAFF_ROLES = [UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR];

const DEFAULT_FORMATS: Partial<Record<ActivityKind, string[]>> = {
  [ActivityKind.ASSIGNMENT]: ['pdf', 'doc', 'docx', 'txt'],
  [ActivityKind.CODING]: ['py', 'ipynb', 'zip', 'txt', 'csv'],
  [ActivityKind.LAB_REPORT]: ['pdf', 'doc', 'docx', 'jpg', 'jpeg', 'png', 'mp4', 'mov'],
  [ActivityKind.PROJECT]: ['pdf', 'doc', 'docx', 'zip', 'py', 'ipynb', 'csv', 'xlsx', 'jpg', 'jpeg', 'png', 'mp4', 'mov'],
};

function isQuestionKind(kind: ActivityKind): boolean {
  return QUESTION_KINDS.includes(kind);
}

@Injectable()
export class ActivitiesService {
  constructor(
    @InjectModel(Activity.name) private readonly activityModel: Model<ActivityDocument>,
    @InjectModel(Section.name) private readonly sectionModel: Model<any>,
    @InjectModel(Lesson.name) private readonly lessonModel: Model<any>,
    @InjectModel(Course.name) private readonly courseModel: Model<any>,
    private readonly access: CourseAccessService,
    private readonly learnerAccess: LearnerAccessService,
    private readonly settings: SettingsService,
  ) {}

  // ---------------------------------------------------------------- Staff: activities

  /** A course's activities in module order */
  async listForStaff(user: AuthUser, courseId: string) {
    await this.access.assertCourse(user, courseId);
    const [activities, sections] = await Promise.all([
      this.activityModel.find({ courseId: oid(courseId) }).lean().exec(),
      this.sectionModel.find({ courseId: oid(courseId) }).select('_id order').lean().exec(),
    ]);
    const sectionOrder = new Map(sections.map((section: any) => [section._id.toString(), section.order]));
    return activities.sort(
      (a: any, b: any) =>
        (sectionOrder.get(a.sectionId.toString()) ?? 0) - (sectionOrder.get(b.sectionId.toString()) ?? 0) || a.order - b.order,
    );
  }

  async findOneForStaff(user: AuthUser, id: string): Promise<ActivityDocument> {
    const activity = await this.activityModel.findById(id).exec();
    if (!activity) throw new NotFoundException('This activity does not exist.');
    await this.access.assertCourse(user, activity.courseId.toString());
    return activity;
  }

  async create(user: AuthUser, dto: CreateActivityDto) {
    const courseId = await this.access.assertSection(user, dto.sectionId);
    if (dto.lessonId) await this.assertLessonInSection(dto.lessonId, dto.sectionId);

    const questionKind = isQuestionKind(dto.kind);
    const exam = dto.kind === ActivityKind.FINAL_EXAM;
    const test = dto.kind === ActivityKind.TIMED_TEST;
    const order = (await this.activityModel.countDocuments({ sectionId: oid(dto.sectionId) }).exec()) + 1;

    const activity = await this.activityModel.create({
      courseId: oid(courseId),
      sectionId: oid(dto.sectionId),
      lessonId: dto.lessonId ? oid(dto.lessonId) : null,
      title: dto.title.trim(),
      instructions: dto.instructions ?? '',
      kind: dto.kind,
      category: dto.category ?? defaultCategory(dto.kind),
      order,
      isRequired: dto.isRequired ?? (exam || dto.kind === ActivityKind.PROJECT),
      maxPoints: questionKind ? 0 : dto.maxPoints ?? 100,
      passPercent: dto.passPercent ?? 60,
      timeLimitMinutes: dto.timeLimitMinutes ?? (exam ? 120 : test ? 30 : null),
      maxAttempts: dto.maxAttempts ?? (exam || test ? 1 : 0),
      shuffleQuestions: dto.shuffleQuestions ?? (exam || test),
      revealAnswers: dto.revealAnswers ?? (exam ? RevealPolicy.AFTER_CLOSE : RevealPolicy.AFTER_SUBMIT),
      opensWeek: dto.opensWeek ?? null,
      dueWeek: dto.dueWeek ?? null,
      dueDayOffset: dto.dueDayOffset ?? 4,
      dueTime: dto.dueTime ?? '23:59',
      submission: {
        allowFiles: true,
        allowLinks: true,
        allowText: dto.kind !== ActivityKind.PROJECT,
        acceptedFormats: DEFAULT_FORMATS[dto.kind] ?? [],
        maxFiles: 5,
        ...(dto.submission ?? {}),
      },
      latePolicy: { allowLate: true, penaltyPerDay: 10, maxPenalty: 50, ...(dto.latePolicy ?? {}) },
      allowResubmission: dto.allowResubmission ?? true,
      selfPacedPeerReview: dto.selfPacedPeerReview ?? dto.kind === ActivityKind.PROJECT,
      holdGrades: dto.holdGrades ?? false,
      createdBy: oid(user.sub),
    });
    return activity.toObject();
  }

  async update(user: AuthUser, id: string, dto: UpdateActivityDto) {
    const activity = await this.findOneForStaff(user, id);

    if (dto.sectionId && dto.sectionId !== activity.sectionId.toString()) {
      const courseId = await this.access.assertSection(user, dto.sectionId);
      if (courseId !== activity.courseId.toString()) throw new BadRequestException('Activities can only move between modules of the same course.');
      activity.sectionId = oid(dto.sectionId);
    }
    if (dto.lessonId !== undefined) {
      if (dto.lessonId) await this.assertLessonInSection(dto.lessonId, activity.sectionId.toString());
      activity.lessonId = dto.lessonId ? oid(dto.lessonId) : null;
    }

    const { sectionId: _section, lessonId: _lesson, submission, latePolicy, maxPoints, ...rest } = dto;
    activity.set(rest);
    if (dto.title) activity.title = dto.title.trim();
    if (submission) activity.set('submission', { ...activity.toObject().submission, ...submission });
    if (latePolicy) activity.set('latePolicy', { ...activity.toObject().latePolicy, ...latePolicy });
    // Question activities total their question points; submissions with a rubric total the rubric
    if (maxPoints !== undefined && !isQuestionKind(activity.kind) && activity.rubric.length === 0) activity.maxPoints = maxPoints;

    if (activity.isPublished) this.assertPublishable(activity);
    await activity.save();
    return activity.toObject();
  }

  async togglePublish(user: AuthUser, id: string) {
    const activity = await this.findOneForStaff(user, id);
    if (!activity.isPublished) this.assertPublishable(activity);
    activity.isPublished = !activity.isPublished;
    await activity.save();
    return activity.toObject();
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    const activity = await this.findOneForStaff(user, id);
    const db = this.activityModel.db;
    const [attempts, submissions] = await Promise.all([
      db.collection('activityattempts').countDocuments({ activityId: activity._id }),
      db.collection('submissions').countDocuments({ activityId: activity._id }),
    ]);
    if (attempts + submissions > 0) {
      throw new BadRequestException('Learners have already taken or handed in this activity. Unpublish it instead, so their grades are kept.');
    }
    await this.activityModel.deleteOne({ _id: activity._id }).exec();
  }

  async reorder(user: AuthUser, sectionId: string, ids: string[]): Promise<void> {
    await this.access.assertSection(user, sectionId);
    await this.activityModel.bulkWrite(
      ids.map((id, index) => ({
        updateOne: { filter: { _id: oid(id), sectionId: oid(sectionId) } as any, update: { $set: { order: index + 1 } } },
      })) as any,
    );
  }

  // ---------------------------------------------------------------- Staff: questions and rubric

  async addQuestion(user: AuthUser, id: string, dto: QuestionDto) {
    const activity = await this.findOneForStaff(user, id);
    if (!isQuestionKind(activity.kind)) throw new BadRequestException('Only quizzes, tests and exams have questions.');
    activity.questions.push(this.cleanQuestion(dto) as any);
    this.recountPoints(activity);
    await activity.save();
    return activity.toObject();
  }

  async updateQuestion(user: AuthUser, id: string, questionId: string, dto: QuestionDto) {
    const activity = await this.findOneForStaff(user, id);
    const index = activity.questions.findIndex((question) => question._id.toString() === questionId);
    if (index === -1) throw new NotFoundException('This question does not exist.');
    activity.questions[index] = { ...this.cleanQuestion(dto), _id: activity.questions[index]._id } as any;
    activity.markModified('questions');
    this.recountPoints(activity);
    if (activity.isPublished) this.assertPublishable(activity);
    await activity.save();
    return activity.toObject();
  }

  async removeQuestion(user: AuthUser, id: string, questionId: string) {
    const activity = await this.findOneForStaff(user, id);
    activity.questions = activity.questions.filter((question) => question._id.toString() !== questionId) as any;
    this.recountPoints(activity);
    if (activity.isPublished && activity.questions.length === 0) {
      throw new BadRequestException('A published activity needs at least one question. Unpublish it first.');
    }
    await activity.save();
    return activity.toObject();
  }

  async reorderQuestions(user: AuthUser, id: string, ids: string[]) {
    const activity = await this.findOneForStaff(user, id);
    const byId = new Map(activity.questions.map((question) => [question._id.toString(), question]));
    if (ids.length !== activity.questions.length || ids.some((questionId) => !byId.has(questionId))) {
      throw new BadRequestException('The new order must include every question exactly once.');
    }
    activity.questions = ids.map((questionId) => byId.get(questionId)!) as any;
    await activity.save();
    return activity.toObject();
  }

  /** Replaces the rubric. The activity is then marked out of the rubric total. */
  async setRubric(user: AuthUser, id: string, dto: RubricDto) {
    const activity = await this.findOneForStaff(user, id);
    if (isQuestionKind(activity.kind)) throw new BadRequestException('Rubrics are for assignments, lab reports and projects.');

    activity.rubric = dto.criteria.map((criterion) => {
      const levels = (criterion.levels ?? []).map((level) => ({
        label: level.label.trim(),
        points: level.points,
        description: level.description?.trim() ?? '',
      }));
      if (levels.some((level) => level.points > criterion.maxPoints)) {
        throw new BadRequestException(`A level in "${criterion.title}" is worth more than the criterion's ${criterion.maxPoints} points.`);
      }
      return {
        ...(criterion._id ? { _id: oid(criterion._id) } : {}),
        title: criterion.title.trim(),
        description: criterion.description?.trim() ?? '',
        maxPoints: criterion.maxPoints,
        levels: levels.sort((a, b) => b.points - a.points),
      };
    }) as any;
    if (activity.rubric.length) activity.maxPoints = activity.rubric.reduce((sum, criterion) => sum + criterion.maxPoints, 0);
    await activity.save();
    return activity.toObject();
  }

  // ---------------------------------------------------------------- Course grade settings

  async getCourseGrading(user: AuthUser | null, courseId: string) {
    if (user) await this.access.assertCourse(user, courseId);
    const course = await this.courseModel.findById(courseId).select('grading').lean().exec();
    if (!course) throw new NotFoundException('This course does not exist.');
    const defaults = await this.settings.get();
    const fallback = {
      weights: { ...defaults.gradingWeights, exam: 0 },
      passMark: defaults.defaultPassMark ?? 60,
    };
    return { ...(course.grading ?? fallback), usingDefaults: !course.grading };
  }

  async updateCourseGrading(user: AuthUser, courseId: string, dto: CourseGradingDto) {
    await this.access.assertCourse(user, courseId, 'coordinator');
    const { quizzes, assignments, project, exam } = dto.weights;
    if (quizzes + assignments + project + exam !== 100) {
      throw new BadRequestException('The four weights must add up to 100.');
    }
    await this.courseModel.updateOne({ _id: oid(courseId) }, { $set: { grading: { weights: dto.weights, passMark: dto.passMark } } }).exec();
    return this.getCourseGrading(user, courseId);
  }

  async resetCourseGrading(user: AuthUser, courseId: string) {
    await this.access.assertCourse(user, courseId, 'coordinator');
    await this.courseModel.updateOne({ _id: oid(courseId) }, { $set: { grading: null } }).exec();
    return this.getCourseGrading(user, courseId);
  }

  // ---------------------------------------------------------------- Learners

  /** Published activities of a course, with this learner's open and due dates. No answers are included. */
  async listForLearner(userId: string, roles: readonly string[] | undefined, courseId: string) {
    const staff = hasAnyRole(roles, STAFF_ROLES);
    if (!staff && !(await this.learnerAccess.check(userId, courseId)).allowed) {
      throw new NotFoundException('Enroll in this course to see its activities.');
    }
    const cohortStart = staff ? null : await this.learnerAccess.cohortStartFor(userId, courseId);
    const activities = await this.activityModel
      .find({ courseId: oid(courseId), isPublished: true })
      .select('-questions -rubric.levels.description')
      .sort({ order: 1 })
      .lean()
      .exec();
    const questionCounts = await this.activityModel
      .aggregate([{ $match: { courseId: oid(courseId), isPublished: true } }, { $project: { count: { $size: '$questions' } } }])
      .exec();
    const counts = new Map(questionCounts.map((row: any) => [row._id.toString(), row.count]));

    return activities.map((activity: any) => ({
      ...activity,
      questionCount: counts.get(activity._id.toString()) ?? 0,
      ...activityDates(activity, cohortStart),
    }));
  }

  // ---------------------------------------------------------------- Helpers

  private async assertLessonInSection(lessonId: string, sectionId: string) {
    const lesson = await this.lessonModel.findById(lessonId).select('sectionId').lean().exec();
    if (!lesson || lesson.sectionId.toString() !== sectionId) {
      throw new BadRequestException('That lesson is not in this module.');
    }
  }

  /** Checks a question makes sense for its type and returns it tidied up */
  private cleanQuestion(dto: QuestionDto) {
    const options = (dto.options ?? [])
      .map((option) => ({ id: option.id.trim(), text: option.text.trim(), isCorrect: Boolean(option.isCorrect) }))
      .filter((option) => option.text);
    const accepted = (dto.acceptedAnswers ?? []).map((answer) => answer.trim()).filter(Boolean);
    const keywords = (dto.keywords ?? []).map((keyword) => keyword.trim().toLowerCase()).filter(Boolean);
    const correctCount = options.filter((option) => option.isCorrect).length;

    switch (dto.type) {
      case QuestionKind.SINGLE_CHOICE:
        if (options.length < 2) throw new BadRequestException('A multiple choice question needs at least two options.');
        if (correctCount !== 1) throw new BadRequestException('Mark exactly one option as correct.');
        break;
      case QuestionKind.MULTIPLE_CHOICE:
        if (options.length < 2) throw new BadRequestException('This question needs at least two options.');
        if (correctCount < 1) throw new BadRequestException('Mark at least one option as correct.');
        break;
      case QuestionKind.TRUE_FALSE:
        if (correctCount !== 1 || options.length !== 2) throw new BadRequestException('Choose whether the statement is true or false.');
        break;
      case QuestionKind.FILL_GAP:
        if (accepted.length === 0) throw new BadRequestException('Add at least one accepted answer.');
        break;
      default:
        break;
    }

    return {
      type: dto.type,
      text: dto.text.trim(),
      options: [QuestionKind.SINGLE_CHOICE, QuestionKind.MULTIPLE_CHOICE, QuestionKind.TRUE_FALSE].includes(dto.type) ? options : [],
      acceptedAnswers: [QuestionKind.FILL_GAP, QuestionKind.SHORT_ANSWER].includes(dto.type) ? accepted : [],
      keywords: dto.type === QuestionKind.SHORT_ANSWER ? keywords : [],
      points: dto.points ?? 1,
      explanation: dto.explanation?.trim() ?? '',
    };
  }

  private recountPoints(activity: ActivityDocument) {
    activity.maxPoints = activity.questions.reduce((sum, question) => sum + (question.points ?? 0), 0);
  }

  private assertPublishable(activity: ActivityDocument) {
    if (isQuestionKind(activity.kind)) {
      if (activity.questions.length === 0) throw new BadRequestException('Add at least one question before publishing.');
      if (activity.maxPoints <= 0) throw new BadRequestException('The questions must be worth at least one point in total.');
    }
    if (SUBMISSION_KINDS.includes(activity.kind)) {
      if (!activity.instructions.trim()) throw new BadRequestException('Write the instructions before publishing.');
      const { allowFiles, allowLinks, allowText } = activity.submission ?? ({} as any);
      if (!allowFiles && !allowLinks && !allowText) throw new BadRequestException('Allow at least one way to hand in work: files, links or text.');
      if (activity.maxPoints <= 0) throw new BadRequestException('Set the total marks before publishing.');
    }
  }
}
