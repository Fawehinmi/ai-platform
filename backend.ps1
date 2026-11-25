# AI-BBI - Phase 7 backend: learner home, teaching dashboard, founder dashboard, payments report
$ErrorActionPreference = "Stop"
$root = (Get-Location).Path
if (-not (Test-Path -LiteralPath (Join-Path $root "nest-cli.json"))) { throw "Run this from your BACKEND project root (the folder with nest-cli.json)." }
if (-not (Test-Path -LiteralPath (Join-Path $root "src/certificates/certificates.module.ts"))) { throw "Run phase6-backend first." }
$utf8 = New-Object System.Text.UTF8Encoding $false
function Write-ProjectFile([string]$RelativePath, [string]$Content) {
  $full = [System.IO.Path]::Combine($root, $RelativePath)
  [System.IO.Directory]::CreateDirectory([System.IO.Path]::GetDirectoryName($full)) | Out-Null
  [System.IO.File]::WriteAllText($full, ($Content -replace "`r`n", "`n") + "`n", $utf8)
  Write-Host "  wrote $RelativePath"
}
function Update-ProjectFile([string]$RelativePath, [string]$Find, [string]$Replace) {
  $full = [System.IO.Path]::Combine($root, $RelativePath)
  $text = [System.IO.File]::ReadAllText($full) -replace "`r`n", "`n"
  $Find = $Find -replace "`r`n", "`n"
  $Replace = $Replace -replace "`r`n", "`n"
  if ($text.Contains($Replace)) { Write-Host "  $RelativePath already updated"; return }
  if (-not $text.Contains($Find)) { throw "Could not update $RelativePath because the expected text was not found. Paste this message to Claude." }
  [System.IO.File]::WriteAllText($full, $text.Replace($Find, $Replace), $utf8)
  Write-Host "  updated $RelativePath"
}
Write-Host "Phase 7 backend: dashboards"

Write-ProjectFile "src/dashboards/dashboards.service.ts" @'
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CourseAccessService } from '../access/course-access.service';
import { ActivityAttempt } from '../activities/activity-attempt.schema';
import { Activity } from '../activities/activity.schema';
import { GradebookService } from '../activities/gradebook.service';
import { Submission } from '../activities/submission.schema';
import { AnnouncementsService } from '../announcements/announcements.service';
import { Application } from '../applications/application.schema';
import { AuthUser } from '../auth/auth-user';
import { Certificate } from '../certificates/certificate.schema';
import { ClassSessionsService } from '../class-sessions/class-sessions.service';
import { CohortAccessService } from '../class-sessions/cohort-access.service';
import { Cohort } from '../cohorts/cohort.schema';
import { Course } from '../courses/course.schema';
import { DiscussionReport } from '../discussions/discussion-report.schema';
import { DiscussionThread } from '../discussions/discussion-thread.schema';
import { Enrollment } from '../enrollments/enrollment.schema';
import { Lesson } from '../lessons/lesson.schema';
import { ProgrammeEnrollment } from '../programme-enrollments/programme-enrollment.schema';
import { User } from '../users/users.schema';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(id);
const DAY = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const name = (person: any) => [person?.firstName, person?.lastName].filter(Boolean).join(' ') || person?.email || 'Learner';
const round = (value: number) => Math.round(value * 10) / 10;

@Injectable()
export class DashboardsService {
  constructor(
    @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<any>,
    @InjectModel(Course.name) private readonly courseModel: Model<any>,
    @InjectModel(Lesson.name) private readonly lessonModel: Model<any>,
    @InjectModel(ProgrammeEnrollment.name) private readonly placeModel: Model<any>,
    @InjectModel(Cohort.name) private readonly cohortModel: Model<any>,
    @InjectModel(User.name) private readonly userModel: Model<any>,
    @InjectModel(Application.name) private readonly applicationModel: Model<any>,
    @InjectModel(Certificate.name) private readonly certificateModel: Model<any>,
    @InjectModel(Activity.name) private readonly activityModel: Model<any>,
    @InjectModel(ActivityAttempt.name) private readonly attemptModel: Model<any>,
    @InjectModel(Submission.name) private readonly submissionModel: Model<any>,
    @InjectModel(DiscussionThread.name) private readonly threadModel: Model<any>,
    @InjectModel(DiscussionReport.name) private readonly reportModel: Model<any>,
    private readonly gradebook: GradebookService,
    private readonly classSessions: ClassSessionsService,
    private readonly cohortAccess: CohortAccessService,
    private readonly announcements: AnnouncementsService,
    private readonly access: CourseAccessService,
  ) {}

  private get db() {
    return this.courseModel.db;
  }

  // ---------------------------------------------------------------- Learner home

  async learner(user: AuthUser) {
    const userId = oid(user.sub);
    const now = new Date();
    const [person, enrollments] = await Promise.all([
      this.userModel.findById(userId).select('firstName').lean().exec(),
      this.enrollmentModel.find({ userId }).sort({ updatedAt: -1 }).lean().exec(),
    ]);
    const courseIds = enrollments.map((item: any) => item.courseId);
    const [courses, sections, lessons] = await Promise.all([
      this.courseModel.find({ _id: { $in: courseIds } }).select('title').lean().exec(),
      this.db.collection('sections').find({ courseId: { $in: courseIds } }).project({ order: 1 }).toArray(),
      this.lessonModel.find({ courseId: { $in: courseIds }, isPublished: true }).select('courseId sectionId title order').lean().exec(),
    ]);
    const titleOf = new Map(courses.map((course: any) => [course._id.toString(), course.title]));
    const sectionOrder = new Map(sections.map((section: any) => [section._id.toString(), section.order ?? 0]));
    const active = enrollments.filter((item: any) => item.status !== 'COMPLETED' && titleOf.has(item.courseId.toString()));

    const continueLearning = active.slice(0, 4).map((item: any) => {
      const done = new Set((item.completedLessons ?? []).map(String));
      const next = lessons
        .filter((lesson: any) => lesson.courseId.toString() === item.courseId.toString() && !done.has(lesson._id.toString()))
        .sort((a: any, b: any) => (sectionOrder.get(a.sectionId.toString()) ?? 0) - (sectionOrder.get(b.sectionId.toString()) ?? 0) || a.order - b.order)[0];
      return { courseId: item.courseId, title: titleOf.get(item.courseId.toString()), progress: item.progressPercentage ?? 0, nextLesson: next ? { _id: next._id, title: next.title } : null };
    });

    const dueSoon: any[] = [];
    for (const item of active.slice(0, 8)) {
      const grades = await this.gradebook.myCourse(user.sub, item.courseId.toString()).catch(() => null);
      for (const entry of grades?.items ?? []) {
        const due = entry.cell.dueAt ? new Date(entry.cell.dueAt) : null;
        if (entry.cell.status === 'none' && due && due > now && due.getTime() - now.getTime() <= 14 * DAY) {
          dueSoon.push({ id: entry.id, source: entry.source, title: entry.title, kind: entry.kind, courseId: item.courseId, courseTitle: titleOf.get(item.courseId.toString()), dueAt: due });
        }
      }
    }
    dueSoon.sort((a, b) => a.dueAt.getTime() - b.dueAt.getTime());

    const [graded, attempts] = await Promise.all([
      this.submissionModel.find({ userId, status: 'graded', 'grade.released': true }).select('activityId courseId grade.percent grade.passed grade.releasedAt grade.gradedAt').sort({ 'grade.gradedAt': -1 }).limit(5).lean().exec(),
      this.attemptModel.find({ userId, status: 'graded', released: true }).select('activityId courseId percent passed submittedAt gradedAt').sort({ submittedAt: -1 }).limit(5).lean().exec(),
    ]);
    const activityTitles = new Map(
      (await this.activityModel.find({ _id: { $in: [...graded, ...attempts].map((item: any) => item.activityId) } }).select('title').lean().exec()).map((item: any) => [item._id.toString(), item.title]),
    );
    const recentGrades = [
      ...graded.map((item: any) => ({ activityId: item.activityId, title: activityTitles.get(item.activityId.toString()), courseTitle: titleOf.get(item.courseId.toString()), percent: item.grade.percent, passed: item.grade.passed, at: item.grade.releasedAt ?? item.grade.gradedAt })),
      ...attempts.map((item: any) => ({ activityId: item.activityId, title: activityTitles.get(item.activityId.toString()), courseTitle: titleOf.get(item.courseId.toString()), percent: item.percent, passed: item.passed, at: item.gradedAt ?? item.submittedAt })),
    ]
      .filter((item) => item.title)
      .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
      .slice(0, 5);

    const [schedule, attendance, news, places, certificates, certificateCount] = await Promise.all([
      this.classSessions.mySchedule(user.sub, {} as any).catch(() => []),
      this.classSessions.myAttendance(user.sub).catch(() => []),
      this.announcements.listMine(user.sub, user.roles, { limit: 3 } as any).catch(() => ({ items: [] })),
      this.placeModel
        .find({ userId, status: { $in: ['active', 'payment_overdue', 'awaiting_payment'] } })
        .populate('programmeId', 'title slug')
        .populate('cohortId', 'name')
        .lean()
        .exec(),
      this.certificateModel.find({ userId, status: 'valid' }).select('title type code number issuedAt').sort({ issuedAt: -1 }).limit(3).lean().exec(),
      this.certificateModel.countDocuments({ userId, status: 'valid' }).exec(),
    ]);

    return {
      firstName: person?.firstName ?? '',
      continueLearning,
      dueSoon: dueSoon.slice(0, 6),
      recentGrades,
      upcomingClasses: (schedule as any[]).filter((item) => item.status === 'scheduled' && new Date(item.endsAt) > now).slice(0, 3),
      attendance,
      announcements: (news as any).items ?? [],
      programmes: places.map((place: any) => {
        const next = [...(place.instalments ?? [])].filter((item: any) => !item.paidAt).sort((a: any, b: any) => a.number - b.number)[0];
        return {
          _id: place._id,
          title: place.programmeId?.title ?? 'Programme',
          slug: place.programmeId?.slug ?? '',
          track: place.track,
          cohortName: place.cohortId?.name ?? null,
          status: place.status,
          nextPayment: next ? { amount: next.amount, dueDate: next.dueDate, number: next.number, of: place.instalments.length } : null,
          accessExpiresAt: place.accessExpiresAt ?? null,
        };
      }),
      certificates,
      counts: { courses: enrollments.length, completed: enrollments.filter((item: any) => item.status === 'COMPLETED').length, certificates: certificateCount },
    };
  }

  // ---------------------------------------------------------------- Teaching dashboard

  async teaching(user: AuthUser) {
    const now = Date.now();
    const courses = await this.courseModel.find(await this.access.manageableCoursesFilter(user)).select('title isPublished').sort({ title: 1 }).lean().exec();
    const courseIds = courses.map((course: any) => course._id);
    const cohortIds = await this.cohortAccess.manageableCohortIds(user);
    const cohortScope = cohortIds === 'all' ? {} : { cohortId: { $in: cohortIds } };

    const [waitingWork, waitingAnswers, recentlyGraded, unanswered, openReports] = await Promise.all([
      this.submissionModel.find({ courseId: { $in: courseIds }, status: 'submitted', $or: [{ reviewMode: 'instructor' }, { peerFallback: true }] }).select('current.submittedAt').lean().exec(),
      this.attemptModel.find({ courseId: { $in: courseIds }, status: 'submitted', needsMarking: true }).select('submittedAt').lean().exec(),
      this.submissionModel.find({ courseId: { $in: courseIds }, 'grade.gradedAt': { $gte: new Date(now - 30 * DAY) }, 'grade.gradedBy': { $ne: null } }).select('current.submittedAt grade.gradedAt').lean().exec(),
      this.threadModel.countDocuments({ kind: 'question', acceptedReplyId: null, hidden: false, $or: [{ space: 'course', courseId: { $in: courseIds } }, { space: 'cohort', ...cohortScope }] }).exec(),
      this.reportModel.countDocuments({ status: 'open', $or: [{ courseId: { $in: courseIds } }, { cohortId: { $ne: null }, ...cohortScope }] }).exec(),
    ]);
    const waitingSince = [...waitingWork.map((item: any) => item.current?.submittedAt), ...waitingAnswers.map((item: any) => item.submittedAt)].filter(Boolean).map((date) => new Date(date).getTime());
    const turnaround = recentlyGraded.map((item: any) => new Date(item.grade.gradedAt).getTime() - new Date(item.current.submittedAt).getTime()).filter((ms) => ms > 0);

    const startOfToday = new Date(new Date().setHours(0, 0, 0, 0));
    const sessions = await this.db
      .collection('classsessions')
      .find({ ...cohortScope, status: 'scheduled', startsAt: { $gte: startOfToday, $lte: new Date(now + 7 * DAY) } })
      .sort({ startsAt: 1 })
      .limit(6)
      .toArray();
    const sessionCohorts = new Map((await this.cohortModel.find({ _id: { $in: sessions.map((item: any) => item.cohortId) } }).select('name').lean().exec()).map((item: any) => [item._id.toString(), item.name]));
    const marked = new Set((await this.db.collection('attendancerecords').distinct('sessionId', { sessionId: { $in: sessions.map((item: any) => item._id) } })).map(String));

    const risk = new Map<string, { userId: string; name: string; studentId: string | null; courses: Set<string>; reasons: Set<string> }>();
    const flag = (userId: string, who: string, studentId: string | null, course: string | null, reason: string) => {
      const entry = risk.get(userId) ?? { userId, name: who, studentId, courses: new Set<string>(), reasons: new Set<string>() };
      if (course) entry.courses.add(course);
      entry.reasons.add(reason);
      risk.set(userId, entry);
    };

    const courseRows: any[] = [];
    const learnerIds = new Set<string>();
    for (const course of courses.slice(0, 12) as any[]) {
      const book = await this.gradebook.forCourse(user, course._id.toString()).catch(() => null);
      const progress = await this.enrollmentModel.aggregate([{ $match: { courseId: course._id } }, { $group: { _id: null, average: { $avg: '$progressPercentage' } } }]).exec();
      for (const row of book?.rows ?? []) {
        learnerIds.add(row.userId);
        if (row.status === 'at_risk' || row.status === 'failed') {
          flag(row.userId, row.name, row.studentId, course.title, row.status === 'failed' ? 'Did not pass the course' : 'Course grade below the pass mark, or a required activity failed');
        }
      }
      courseRows.push({
        _id: course._id,
        title: course.title,
        isPublished: course.isPublished,
        learners: book?.summary.learners ?? 0,
        averageProgress: progress[0]?.average ? Math.round(progress[0].average) : 0,
        averageGrade: book?.summary.average ?? null,
        atRisk: book?.summary.atRisk ?? 0,
      });
    }

    const runningCohorts = await this.cohortModel.find({ ...(cohortIds === 'all' ? {} : { _id: { $in: cohortIds } }), status: 'running' }).select('_id').lean().exec();
    for (const cohort of runningCohorts as any[]) {
      const report = await this.classSessions.cohortAttendance(user, cohort._id.toString()).catch(() => null);
      for (const learner of report?.learners ?? []) {
        learnerIds.add(learner.userId);
        if (learner.rate !== null && learner.rate < 75) flag(learner.userId, learner.name, learner.studentId, null, `Attendance ${learner.rate}%`);
      }
    }

    const idle = await this.userModel
      .find({ _id: { $in: [...learnerIds].map(oid) }, $or: [{ lastLogin: { $lt: new Date(now - 14 * DAY) } }, { lastLogin: null }] })
      .select('firstName lastName email studentId lastLogin')
      .lean()
      .exec();
    for (const person of idle as any[]) {
      const days = person.lastLogin ? Math.floor((now - new Date(person.lastLogin).getTime()) / DAY) : null;
      flag(person._id.toString(), name(person), person.studentId ?? null, null, days === null ? 'Has never signed in' : `Not signed in for ${days} days`);
    }

    const hardest = await this.attemptModel
      .aggregate([
        { $match: { courseId: { $in: courseIds }, status: 'graded' } },
        { $unwind: '$answers' },
        { $match: { 'answers.correct': { $ne: null } } },
        { $group: { _id: { activityId: '$activityId', questionId: '$answers.questionId' }, total: { $sum: 1 }, correct: { $sum: { $cond: ['$answers.correct', 1, 0] } } } },
        { $match: { total: { $gte: 3 } } },
        { $project: { total: 1, rate: { $divide: ['$correct', '$total'] } } },
        { $sort: { rate: 1 } },
        { $limit: 5 },
      ])
      .exec();
    const hardActivities = await this.activityModel.find({ _id: { $in: hardest.map((item: any) => item._id.activityId) } }).select('title questions._id questions.text').lean().exec();

    return {
      marking: {
        waiting: waitingSince.length,
        oldestHours: waitingSince.length ? Math.round((now - Math.min(...waitingSince)) / HOUR) : null,
        averageTurnaroundHours: turnaround.length ? round(turnaround.reduce((sum, ms) => sum + ms, 0) / turnaround.length / HOUR) : null,
      },
      discussions: { unanswered, openReports },
      classes: sessions.map((item: any) => ({
        _id: item._id,
        title: item.title,
        startsAt: item.startsAt,
        endsAt: item.endsAt,
        cohortName: sessionCohorts.get(item.cohortId.toString()) ?? 'Cohort',
        attendanceTaken: marked.has(item._id.toString()),
        started: new Date(item.startsAt).getTime() <= now,
      })),
      courses: courseRows,
      atRisk: [...risk.values()]
        .map((entry) => ({ userId: entry.userId, name: entry.name, studentId: entry.studentId, courses: [...entry.courses], reasons: [...entry.reasons] }))
        .sort((a, b) => b.reasons.length - a.reasons.length)
        .slice(0, 20),
      hardestQuestions: hardest.map((item: any) => {
        const activity: any = hardActivities.find((entry: any) => entry._id.toString() === item._id.activityId.toString());
        const question = activity?.questions?.find((entry: any) => entry._id.toString() === item._id.questionId.toString());
        return { activityId: item._id.activityId, activityTitle: activity?.title ?? 'Activity', question: question?.text ?? 'Question', correctRate: Math.round(item.rate * 100), answers: item.total };
      }),
    };
  }

  // ---------------------------------------------------------------- Founder dashboard

  async overview() {
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const yearStart = new Date(now.getFullYear(), 0, 1);
    const sixMonths = new Date(now.getFullYear(), now.getMonth() - 5, 1);
    const payments = this.db.collection('payments');
    const sum = async (match: Record<string, unknown>) => (await payments.aggregate([{ $match: { status: 'success', ...match } }, { $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 } } }]).toArray())[0] ?? { total: 0, count: 0 };

    const [thisMonth, lastMonth, thisYear, byMonth, renewalsPaid] = await Promise.all([
      sum({ paidAt: { $gte: monthStart } }),
      sum({ paidAt: { $gte: lastMonthStart, $lt: monthStart } }),
      sum({ paidAt: { $gte: yearStart } }),
      payments
        .aggregate([
          { $match: { status: 'success', paidAt: { $gte: sixMonths } } },
          { $group: { _id: { y: { $year: '$paidAt' }, m: { $month: '$paidAt' }, type: '$type' }, total: { $sum: '$amount' } } },
        ])
        .toArray(),
      sum({ purpose: 'renewal', paidAt: { $gte: new Date(now.getTime() - 30 * DAY) } }),
    ]);
    const months = Array.from({ length: 6 }, (_, index) => {
      const date = new Date(now.getFullYear(), now.getMonth() - 5 + index, 1);
      const of = (type: string) => byMonth.find((row: any) => row._id.y === date.getFullYear() && row._id.m === date.getMonth() + 1 && row._id.type === type)?.total ?? 0;
      return { month: new Intl.DateTimeFormat('en-NG', { month: 'short', year: 'numeric' }).format(date), course: of('course'), programme: of('programme') };
    });

    const owed = (
      await this.placeModel
        .aggregate([
          { $match: { status: { $in: ['active', 'payment_overdue'] } } },
          { $unwind: '$instalments' },
          { $match: { 'instalments.paidAt': null } },
          {
            $group: {
              _id: null,
              outstanding: { $sum: '$instalments.amount' },
              overdue: { $sum: { $cond: [{ $lt: ['$instalments.dueDate', now] }, '$instalments.amount', 0] } },
              overdueLearners: { $addToSet: { $cond: [{ $lt: ['$instalments.dueDate', now] }, '$userId', null] } },
            },
          },
        ])
        .exec()
    )[0];

    const [students, newStudents, activeStudents, places, applications, certificates, certificatesThisMonth, enquiries, markingWork, markingAnswers, reports, endingSoon] = await Promise.all([
      this.userModel.countDocuments({ roles: 'STUDENT' }).exec(),
      this.userModel.countDocuments({ roles: 'STUDENT', createdAt: { $gte: monthStart } }).exec(),
      this.userModel.countDocuments({ roles: 'STUDENT', lastLogin: { $gte: new Date(now.getTime() - 30 * DAY) } }).exec(),
      this.placeModel.aggregate([{ $match: { status: { $in: ['active', 'payment_overdue'] } } }, { $group: { _id: '$track', count: { $sum: 1 } } }]).exec(),
      this.applicationModel.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]).exec(),
      this.certificateModel.countDocuments({ status: 'valid' }).exec(),
      this.certificateModel.countDocuments({ status: 'valid', issuedAt: { $gte: monthStart } }).exec(),
      this.db.collection('enquiries').countDocuments({ status: 'new' }),
      this.submissionModel.countDocuments({ status: 'submitted', $or: [{ reviewMode: 'instructor' }, { peerFallback: true }] }).exec(),
      this.attemptModel.countDocuments({ status: 'submitted', needsMarking: true }).exec(),
      this.reportModel.countDocuments({ status: 'open' }).exec(),
      this.placeModel.countDocuments({ track: 'self_paced', status: 'active', accessExpiresAt: { $gte: now, $lte: new Date(now.getTime() + 30 * DAY) } }).exec(),
    ]);

    const cohorts = await this.cohortModel.find({ status: { $in: ['open', 'running'] } }).populate('programmeId', 'title').sort({ startDate: 1 }).lean().exec();
    const cohortRows: any[] = [];
    for (const cohort of cohorts as any[]) {
      const [money] = await this.placeModel
        .aggregate([
          { $match: { cohortId: cohort._id, status: { $in: ['active', 'payment_overdue', 'completed'] } } },
          { $group: { _id: null, places: { $sum: 1 }, expected: { $sum: '$totalPrice' }, collected: { $sum: '$amountPaid' } } },
        ])
        .exec();
      const sessionIds = await this.db.collection('classsessions').distinct('_id', { cohortId: cohort._id, status: 'scheduled', startsAt: { $lte: now } });
      const [attendance] = await this.db
        .collection('attendancerecords')
        .aggregate([{ $match: { sessionId: { $in: sessionIds } } }, { $group: { _id: null, marked: { $sum: 1 }, attended: { $sum: { $cond: [{ $in: ['$status', ['present', 'late']] }, 1, 0] } } } }])
        .toArray();
      cohortRows.push({
        _id: cohort._id,
        name: cohort.name,
        programme: cohort.programmeId?.title ?? '',
        status: cohort.status,
        startDate: cohort.startDate,
        capacity: cohort.capacity ?? null,
        places: money?.places ?? 0,
        expected: money?.expected ?? 0,
        collected: money?.collected ?? 0,
        attendance: attendance?.marked ? Math.round((attendance.attended / attendance.marked) * 100) : null,
      });
    }

    const statusCount = (status: string) => applications.find((row: any) => row._id === status)?.count ?? 0;
    return {
      revenue: { thisMonth: thisMonth.total, lastMonth: lastMonth.total, thisYear: thisYear.total, paymentsThisMonth: thisMonth.count, months },
      owed: { outstanding: owed?.outstanding ?? 0, overdue: owed?.overdue ?? 0, overdueLearners: (owed?.overdueLearners ?? []).filter(Boolean).length },
      learners: {
        total: students,
        newThisMonth: newStudents,
        activeLast30Days: activeStudents,
        cohortPlaces: places.find((row: any) => row._id === 'cohort')?.count ?? 0,
        selfPacedPlaces: places.find((row: any) => row._id === 'self_paced')?.count ?? 0,
      },
      admissions: {
        awaitingDecision: statusCount('under_review') + statusCount('placement'),
        offered: statusCount('admitted'),
        enrolled: statusCount('enrolled'),
        waitlisted: statusCount('waitlisted'),
        rejected: statusCount('rejected'),
        expired: statusCount('offer_expired'),
        total: applications.reduce((total: number, row: any) => total + row.count, 0),
      },
      renewals: { endingWithin30Days: endingSoon, paidLast30Days: renewalsPaid.count, paidAmountLast30Days: renewalsPaid.total },
      certificates: { total: certificates, thisMonth: certificatesThisMonth },
      attention: { newEnquiries: enquiries, markingBacklog: markingWork + markingAnswers, openReports: reports },
      cohorts: cohortRows,
    };
  }

  /** Successful payments in a date range, newest first */
  async paymentsReport(from?: string, to?: string) {
    const end = to ? new Date(new Date(to).getTime() + DAY) : new Date();
    const start = from ? new Date(from) : new Date(end.getTime() - 31 * DAY);
    const rows = await this.db.collection('payments').find({ status: 'success', paidAt: { $gte: start, $lt: end } }).sort({ paidAt: -1 }).limit(5000).toArray();
    const people = await this.userModel.find({ _id: { $in: rows.map((row: any) => row.userId) } }).select('firstName lastName email studentId').lean().exec();
    const personById = new Map(people.map((person: any) => [person._id.toString(), person]));
    return rows.map((row: any) => {
      const person: any = personById.get(row.userId?.toString());
      return {
        paidAt: row.paidAt,
        reference: row.reference,
        name: name(person),
        email: person?.email ?? '',
        studentId: person?.studentId ?? '',
        type: row.type,
        purpose: row.purpose ?? '',
        description: row.description ?? '',
        amount: row.amount,
      };
    });
  }
}
'@

Write-ProjectFile "src/dashboards/dashboards.controller.ts" @'
import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { UserRole } from '../users/roles';
import { DashboardsService } from './dashboards.service';

@UseGuards(AuthGuard)
@Controller('dashboard')
export class LearnerDashboardController {
  constructor(private readonly dashboards: DashboardsService) {}

  @Get('learner')
  learner(@Req() req: AuthRequest) {
    return this.dashboards.learner(req.user);
  }
}

@UseGuards(AuthGuard, RolesGuard)
@Controller('admin/dashboard')
export class AdminDashboardController {
  constructor(private readonly dashboards: DashboardsService) {}

  @Get('teaching')
  @Roles(UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR)
  teaching(@Req() req: AuthRequest) {
    return this.dashboards.teaching(req.user);
  }

  @Get('overview')
  @Roles(UserRole.ADMIN)
  overview() {
    return this.dashboards.overview();
  }

  @Get('reports/payments')
  @Roles(UserRole.ADMIN)
  payments(@Query('from') from?: string, @Query('to') to?: string) {
    const valid = (value?: string) => (value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined);
    return this.dashboards.paymentsReport(valid(from), valid(to));
  }
}
'@

Write-ProjectFile "src/dashboards/dashboards.module.ts" @'
import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ActivitiesModule } from '../activities/activities.module';
import { AnnouncementsModule } from '../announcements/announcements.module';
import { Application, ApplicationSchema } from '../applications/application.schema';
import { Certificate, CertificateSchema } from '../certificates/certificate.schema';
import { ClassSessionsModule } from '../class-sessions/class-sessions.module';
import { Cohort, CohortSchema } from '../cohorts/cohort.schema';
import { Course, CourseSchema } from '../courses/course.schema';
import { DiscussionsModule } from '../discussions/discussions.module';
import { Enrollment, EnrollmentSchema } from '../enrollments/enrollment.schema';
import { Lesson, LessonSchema } from '../lessons/lesson.schema';
import { ProgrammeEnrollment, ProgrammeEnrollmentSchema } from '../programme-enrollments/programme-enrollment.schema';
import { User, UserSchema } from '../users/users.schema';
import { AdminDashboardController, LearnerDashboardController } from './dashboards.controller';
import { DashboardsService } from './dashboards.service';

@Module({
  imports: [
    ActivitiesModule,
    ClassSessionsModule,
    AnnouncementsModule,
    DiscussionsModule,
    MongooseModule.forFeature([
      { name: Enrollment.name, schema: EnrollmentSchema },
      { name: Course.name, schema: CourseSchema },
      { name: Lesson.name, schema: LessonSchema },
      { name: ProgrammeEnrollment.name, schema: ProgrammeEnrollmentSchema },
      { name: Cohort.name, schema: CohortSchema },
      { name: User.name, schema: UserSchema },
      { name: Application.name, schema: ApplicationSchema },
      { name: Certificate.name, schema: CertificateSchema },
    ]),
  ],
  providers: [DashboardsService],
  controllers: [LearnerDashboardController, AdminDashboardController],
})
export class DashboardsModule {}
'@

Update-ProjectFile "src/app.module.ts" `
  "import { CertificatesModule } from './certificates/certificates.module';" `
  "import { CertificatesModule } from './certificates/certificates.module';`nimport { DashboardsModule } from './dashboards/dashboards.module';"
Update-ProjectFile "src/app.module.ts" `
  "    CertificatesModule," `
  "    CertificatesModule,`n    DashboardsModule,"

Write-Host ""
Write-Host "Done. Restart with: npm run start:dev"