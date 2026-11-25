import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CourseAccessService } from '../access/course-access.service';
import { AuthUser } from '../auth/auth-user';
import { Cohort } from '../cohorts/cohort.schema';
import { Course } from '../courses/course.schema';
import { Enrollment } from '../enrollments/enrollment.schema';
import { LearnerAccessService } from '../learner-access/learner-access.service';
import { ProgrammeEnrollment, ProgrammeEnrollmentStatus, ProgrammeTrack } from '../programme-enrollments/programme-enrollment.schema';
import { SettingsService } from '../settings/settings.service';
import { User } from '../users/users.schema';
import { activityDates } from './activity-schedule';
import { ActivityAttempt, AttemptStatus } from './activity-attempt.schema';
import { Activity, GradeCategory, QUESTION_KINDS } from './activity.schema';
import { Submission, SubmissionStatus } from './submission.schema';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(id);
const CATEGORIES: GradeCategory[] = [GradeCategory.QUIZZES, GradeCategory.ASSIGNMENTS, GradeCategory.PROJECT, GradeCategory.EXAM];
const LEARNER_STATUSES = [
  ProgrammeEnrollmentStatus.ACTIVE,
  ProgrammeEnrollmentStatus.PAYMENT_OVERDUE,
  ProgrammeEnrollmentStatus.COMPLETED,
  ProgrammeEnrollmentStatus.EXPIRED,
];

export type CellStatus = 'graded' | 'pending' | 'returned' | 'missing' | 'none';
export type LearnerStatus = 'on_track' | 'at_risk' | 'passed' | 'failed';

export interface GradeColumn {
  id: string;
  source: 'activity' | 'lesson_quiz';
  title: string;
  kind: string;
  category: GradeCategory;
  maxPoints: number;
  passPercent: number;
  isRequired: boolean;
  schedule: { opensWeek?: number | null; dueWeek?: number | null; dueDayOffset?: number; dueTime?: string } | null;
}

export interface GradeCell {
  status: CellStatus;
  percent: number | null;
  late?: boolean;
  dueAt?: Date | null;
}

interface LearnerInfo {
  userId: string;
  name: string;
  email: string;
  studentId: string | null;
  cohortId: string | null;
  cohortName: string | null;
  cohortStart: Date | null;
  track: 'cohort' | 'self_paced' | 'single_course';
}

@Injectable()
export class GradebookService {
  constructor(
    @InjectModel(Activity.name) private readonly activityModel: Model<any>,
    @InjectModel(ActivityAttempt.name) private readonly attemptModel: Model<any>,
    @InjectModel(Submission.name) private readonly submissionModel: Model<any>,
    @InjectModel(Course.name) private readonly courseModel: Model<any>,
    @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<any>,
    @InjectModel(ProgrammeEnrollment.name) private readonly programmeEnrollmentModel: Model<any>,
    @InjectModel(Cohort.name) private readonly cohortModel: Model<any>,
    @InjectModel(User.name) private readonly userModel: Model<any>,
    private readonly access: CourseAccessService,
    private readonly learnerAccess: LearnerAccessService,
    private readonly settings: SettingsService,
  ) {}

  // ---------------------------------------------------------------- Staff

  async forCourse(user: AuthUser, courseId: string, cohortId?: string) {
    await this.access.assertCourse(user, courseId);
    const course = await this.loadCourse(courseId);
    const [grading, columns, learners, cohorts] = await Promise.all([
      this.grading(course),
      this.columns(course._id),
      this.learners(course, cohortId),
      course.programmeId
        ? this.cohortModel.find({ programmeId: course.programmeId }).select('name startDate').sort({ startDate: -1 }).lean().exec()
        : Promise.resolve([]),
    ]);
    const cells = await this.cells(columns, learners);
    const rows = learners.map((learner) => this.row(learner, columns, cells.get(learner.userId) ?? {}, grading));
    rows.sort((a, b) => a.name.localeCompare(b.name));

    const graded = rows.filter((row) => row.grade !== null);
    return {
      course: { _id: course._id, title: course.title },
      grading,
      cohorts,
      columns,
      rows,
      summary: {
        learners: rows.length,
        average: graded.length ? Math.round(graded.reduce((sum, row) => sum + (row.grade ?? 0), 0) / graded.length) : null,
        atRisk: rows.filter((row) => row.status === 'at_risk' || row.status === 'failed').length,
        passed: rows.filter((row) => row.status === 'passed').length,
      },
    };
  }

  // ---------------------------------------------------------------- Learners

  /** A learner's grades across every course they're enrolled in */
  async myCourses(userId: string) {
    const enrollments = await this.enrollmentModel.find({ userId: oid(userId) }).select('courseId').lean().exec();
    const results: any[] = [];
    for (const enrollment of enrollments) {
      const course = await this.courseModel.findById(enrollment.courseId).select('title slug thumbnail programmeId grading').lean().exec();
      if (!course) continue;
      const detail = await this.forLearnerCourse(userId, course);
      if (!detail || detail.items.length === 0) continue;
      results.push({
        course: { _id: course._id, title: course.title, slug: course.slug, thumbnail: course.thumbnail ?? null },
        grade: detail.grade,
        status: detail.status,
        passMark: detail.grading.passMark,
        graded: detail.items.filter((item) => item.cell.status === 'graded').length,
        total: detail.items.length,
        pending: detail.items.filter((item) => item.cell.status === 'pending').length,
        nextDue: detail.items
          .filter((item) => item.cell.status === 'none' && item.cell.dueAt && new Date(item.cell.dueAt) > new Date())
          .sort((a, b) => new Date(a.cell.dueAt!).getTime() - new Date(b.cell.dueAt!).getTime())[0] ?? null,
      });
    }
    return results;
  }

  async myCourse(userId: string, courseId: string) {
    if (!(await this.learnerAccess.check(userId, courseId)).allowed) throw new ForbiddenException('Enroll in this course to see your grades.');
    const course = await this.loadCourse(courseId);
    return this.forLearnerCourse(userId, course);
  }

  private async forLearnerCourse(userId: string, course: any) {
    const [grading, columns, learners] = await Promise.all([this.grading(course), this.columns(course._id), this.learners(course, undefined, userId)]);
    const learner = learners[0];
    if (!learner) return null;
    const cells = (await this.cells(columns, [learner])).get(userId) ?? {};
    const row = this.row(learner, columns, cells, grading);
    return {
      course: { _id: course._id, title: course.title },
      grading,
      track: learner.track,
      categories: row.categories,
      grade: row.grade,
      status: row.status,
      items: columns.map((column) => ({
        id: column.id,
        source: column.source,
        title: column.title,
        kind: column.kind,
        category: column.category,
        isRequired: column.isRequired,
        passPercent: column.passPercent,
        cell: cells[column.id] ?? { status: 'none' as CellStatus, percent: null },
      })),
    };
  }

  // ---------------------------------------------------------------- Building blocks

  private async loadCourse(courseId: string) {
    const course = await this.courseModel.findById(courseId).select('title programmeId grading').lean().exec();
    if (!course) throw new NotFoundException('This course does not exist.');
    return course;
  }

  private async grading(course: any) {
    if (course.grading) return course.grading as { weights: Record<GradeCategory, number>; passMark: number };
    const defaults = await this.settings.get();
    return {
      weights: { ...defaults.gradingWeights, exam: 0 } as Record<GradeCategory, number>,
      passMark: defaults.defaultPassMark ?? 60,
    };
  }

  /** Published activities and older lesson quizzes, in module order */
  private async columns(courseId: Types.ObjectId): Promise<GradeColumn[]> {
    const db = this.activityModel.db;
    const [activities, sections, lessons, legacy] = await Promise.all([
      this.activityModel.find({ courseId, isPublished: true }).lean().exec(),
      db.collection('sections').find({ courseId }).project({ order: 1 }).toArray(),
      db.collection('lessons').find({ courseId }).project({ sectionId: 1, order: 1, isPublished: 1 }).toArray(),
      db.collection('assessments').find({ courseId, type: 'quiz' }).toArray(),
    ]);
    const sectionOrder = new Map(sections.map((section: any) => [section._id.toString(), section.order ?? 0]));
    const lessonById = new Map(lessons.map((lesson: any) => [lesson._id.toString(), lesson]));

    const columns: (GradeColumn & { sort: number[] })[] = activities.map((activity: any) => ({
      id: activity._id.toString(),
      source: 'activity' as const,
      title: activity.title,
      kind: activity.kind,
      category: activity.category,
      maxPoints: activity.maxPoints,
      passPercent: activity.passPercent,
      isRequired: activity.isRequired,
      schedule: { opensWeek: activity.opensWeek, dueWeek: activity.dueWeek, dueDayOffset: activity.dueDayOffset, dueTime: activity.dueTime },
      sort: [sectionOrder.get(activity.sectionId.toString()) ?? 0, 1000 + activity.order],
    }));

    for (const quiz of legacy as any[]) {
      const lesson: any = quiz.lessonId ? lessonById.get(quiz.lessonId.toString()) : null;
      if (lesson && lesson.isPublished === false) continue;
      columns.push({
        id: quiz._id.toString(),
        source: 'lesson_quiz',
        title: quiz.title || 'Lesson quiz',
        kind: 'lesson_quiz',
        category: GradeCategory.QUIZZES,
        maxPoints: 100,
        passPercent: quiz.passMark ?? 70,
        isRequired: Boolean(quiz.isRequired),
        schedule: null,
        sort: [lesson ? sectionOrder.get(lesson.sectionId?.toString()) ?? 0 : 0, lesson?.order ?? 0],
      });
    }

    return columns
      .sort((a, b) => a.sort[0] - b.sort[0] || a.sort[1] - b.sort[1])
      .map(({ sort: _sort, ...column }) => column);
  }

  /** Everyone taking the course: direct enrollments plus the programme's learners */
  private async learners(course: any, cohortId?: string, onlyUserId?: string): Promise<LearnerInfo[]> {
    const byUser = new Map<string, Omit<LearnerInfo, 'name' | 'email' | 'studentId'>>();

    if (!cohortId) {
      const enrollments = await this.enrollmentModel
        .find({ courseId: course._id, ...(onlyUserId ? { userId: oid(onlyUserId) } : {}) })
        .select('userId')
        .lean()
        .exec();
      for (const enrollment of enrollments) {
        byUser.set(enrollment.userId.toString(), { userId: enrollment.userId.toString(), cohortId: null, cohortName: null, cohortStart: null, track: 'single_course' });
      }
    }

    if (course.programmeId) {
      const filter: Record<string, unknown> = { programmeId: course.programmeId, status: { $in: LEARNER_STATUSES } };
      if (cohortId) filter.cohortId = oid(cohortId);
      if (onlyUserId) filter.userId = oid(onlyUserId);
      const programmeEnrollments = await this.programmeEnrollmentModel.find(filter as any).select('userId track cohortId').lean().exec();
      const cohortIds = programmeEnrollments.filter((item: any) => item.cohortId).map((item: any) => item.cohortId);
      const cohorts = await this.cohortModel.find({ _id: { $in: cohortIds } }).select('name startDate').lean().exec();
      const cohortById = new Map(cohorts.map((cohort: any) => [cohort._id.toString(), cohort]));
      for (const item of programmeEnrollments as any[]) {
        const cohort: any = item.track === ProgrammeTrack.COHORT && item.cohortId ? cohortById.get(item.cohortId.toString()) : null;
        byUser.set(item.userId.toString(), {
          userId: item.userId.toString(),
          cohortId: cohort ? cohort._id.toString() : null,
          cohortName: cohort?.name ?? null,
          cohortStart: cohort?.startDate ? new Date(cohort.startDate) : null,
          track: cohort ? 'cohort' : 'self_paced',
        });
      }
    }

    const people = await this.userModel
      .find({ _id: { $in: [...byUser.keys()].map(oid) } })
      .select('firstName lastName email studentId')
      .lean()
      .exec();
    return people.map((person: any) => ({
      ...byUser.get(person._id.toString())!,
      name: [person.firstName, person.lastName].filter(Boolean).join(' ') || person.email,
      email: person.email,
      studentId: person.studentId ?? null,
    }));
  }

  /** Every learner's result for every column */
  private async cells(columns: GradeColumn[], learners: LearnerInfo[]): Promise<Map<string, Record<string, GradeCell>>> {
    const userIds = learners.map((learner) => oid(learner.userId));
    const activityIds = columns.filter((column) => column.source === 'activity').map((column) => oid(column.id));
    const quizIds = columns.filter((column) => column.source === 'lesson_quiz').map((column) => oid(column.id));

    const [attempts, submissions, legacyAttempts] = await Promise.all([
      this.attemptModel
        .find({ activityId: { $in: activityIds }, userId: { $in: userIds }, status: { $ne: AttemptStatus.IN_PROGRESS } })
        .select('activityId userId status percent released')
        .lean()
        .exec(),
      this.submissionModel
        .find({ activityId: { $in: activityIds }, userId: { $in: userIds } })
        .select('activityId userId status grade current.isLate')
        .lean()
        .exec(),
      quizIds.length
        ? this.activityModel.db.collection('quizattempts').find({ assessmentId: { $in: quizIds }, userId: { $in: userIds } }).project({ assessmentId: 1, userId: 1, percentage: 1 }).toArray()
        : Promise.resolve([]),
    ]);

    const key = (column: string, user: string) => `${column}:${user}`;
    const work = new Map<string, GradeCell>();

    for (const attempt of attempts as any[]) {
      const id = key(attempt.activityId.toString(), attempt.userId.toString());
      const current = work.get(id);
      if (attempt.status === AttemptStatus.GRADED && attempt.released) {
        if (!current || current.status !== 'graded' || (current.percent ?? 0) < attempt.percent) work.set(id, { status: 'graded', percent: attempt.percent });
      } else if (!current) {
        work.set(id, { status: 'pending', percent: null });
      }
    }
    for (const submission of submissions as any[]) {
      const id = key(submission.activityId.toString(), submission.userId.toString());
      const late = Boolean(submission.current?.isLate);
      if (submission.status === SubmissionStatus.GRADED && submission.grade?.released) work.set(id, { status: 'graded', percent: submission.grade.percent, late });
      else if (submission.status === SubmissionStatus.RETURNED) work.set(id, { status: 'returned', percent: null, late });
      else work.set(id, { status: 'pending', percent: null, late });
    }
    for (const attempt of legacyAttempts as any[]) {
      const id = key(attempt.assessmentId.toString(), attempt.userId.toString());
      const current = work.get(id);
      const percent = Math.round(attempt.percentage ?? 0);
      if (!current || (current.percent ?? 0) < percent) work.set(id, { status: 'graded', percent });
    }

    const now = Date.now();
    const result = new Map<string, Record<string, GradeCell>>();
    for (const learner of learners) {
      const row: Record<string, GradeCell> = {};
      for (const column of columns) {
        const dueAt = column.schedule ? activityDates(column.schedule, learner.cohortStart).dueAt : null;
        const found = work.get(key(column.id, learner.userId));
        if (found) row[column.id] = { ...found, dueAt };
        else if (dueAt && dueAt.getTime() < now) row[column.id] = { status: 'missing', percent: 0, dueAt };
        else row[column.id] = { status: 'none', percent: null, dueAt };
      }
      result.set(learner.userId, row);
    }
    return result;
  }

  /** Category averages, weighted course grade and status for one learner */
  private row(learner: LearnerInfo, columns: GradeColumn[], cells: Record<string, GradeCell>, grading: { weights: Record<GradeCategory, number>; passMark: number }) {
    const categories = {} as Record<GradeCategory, number | null>;
    for (const category of CATEGORIES) {
      const counted = columns
        .filter((column) => column.category === category)
        .map((column) => cells[column.id])
        .filter((cell) => cell && (cell.status === 'graded' || cell.status === 'missing'));
      categories[category] = counted.length ? Math.round(counted.reduce((sum, cell) => sum + (cell.percent ?? 0), 0) / counted.length) : null;
    }

    let weightTotal = 0;
    let weighted = 0;
    for (const category of CATEGORIES) {
      const weight = grading.weights[category] ?? 0;
      if (weight > 0 && categories[category] !== null) {
        weightTotal += weight;
        weighted += weight * (categories[category] as number);
      }
    }
    const grade = weightTotal ? Math.round(weighted / weightTotal) : null;

    const requiredFailed = columns.some((column) => {
      const cell = cells[column.id];
      return column.isRequired && cell && (cell.status === 'missing' || (cell.status === 'graded' && (cell.percent ?? 0) < column.passPercent));
    });
    const allMarked = columns.length > 0 && columns.every((column) => ['graded', 'missing'].includes(cells[column.id]?.status));

    let status: LearnerStatus;
    if (allMarked) status = grade !== null && grade >= grading.passMark && !requiredFailed ? 'passed' : 'failed';
    else status = requiredFailed || (grade !== null && grade < grading.passMark) ? 'at_risk' : 'on_track';

    return {
      userId: learner.userId,
      name: learner.name,
      email: learner.email,
      studentId: learner.studentId,
      cohortName: learner.cohortName,
      track: learner.track,
      cells,
      categories,
      grade,
      status,
    };
  }
}
