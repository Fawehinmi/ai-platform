import { BadRequestException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { v2 as cloudinary } from 'cloudinary';
import { Model, Types } from 'mongoose';
import { CourseAccessService } from '../access/course-access.service';
import { AuthUser } from '../auth/auth-user';
import { Course } from '../courses/course.schema';
import { Enrollment, EnrollmentSource } from '../enrollments/enrollment.schema';
import { LearnerAccessService } from '../learner-access/learner-access.service';
import { MailService } from '../mailer/mail.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ProgrammeEnrollment, ProgrammeTrack } from '../programme-enrollments/programme-enrollment.schema';
import { hasAnyRole, UserRole } from '../users/roles';
import { User } from '../users/users.schema';
import { activityDates } from './activity-schedule';
import { ActivityAttempt, AttemptStatus } from './activity-attempt.schema';
import { Activity, ActivityDocument, SUBMISSION_KINDS } from './activity.schema';
import { ReviewMode, Submission, SubmissionDocument, SubmissionStatus } from './submission.schema';
import { GradeSubmissionDto, GradingQueueQueryDto, SubmitWorkDto } from './submissions.dto';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(id);
const STAFF_ROLES = [UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR];
const DAY_MS = 24 * 60 * 60 * 1000;
const MB = 1024 * 1024;
const VIDEO_FORMATS = ['mp4', 'mov', 'avi', 'webm', 'mkv', 'm4v'];
const IMAGE_FORMATS = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'heic'];
const round2 = (value: number) => Math.round(value * 100) / 100;

function extensionOf(name: string): string {
  return name.match(/\.([a-z0-9]{1,8})$/i)?.[1]?.toLowerCase() ?? '';
}

@Injectable()
export class SubmissionsService {
  constructor(
    @InjectModel(Activity.name) private readonly activityModel: Model<ActivityDocument>,
    @InjectModel(Submission.name) private readonly submissionModel: Model<SubmissionDocument>,
    @InjectModel(ActivityAttempt.name) private readonly attemptModel: Model<any>,
    @InjectModel(Course.name) private readonly courseModel: Model<any>,
    @InjectModel(User.name) private readonly userModel: Model<any>,
    @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<any>,
    @InjectModel(ProgrammeEnrollment.name) private readonly programmeEnrollmentModel: Model<any>,
    private readonly learnerAccess: LearnerAccessService,
    private readonly access: CourseAccessService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
  ) {}

  // ---------------------------------------------------------------- Learners

  /** The activity and the learner's submission, with what they can do next */
  async mine(userId: string, roles: readonly string[] | undefined, activityId: string) {
    const { activity, opensAt, dueAt } = await this.learnerContext(userId, roles, activityId);
    const submission = await this.submissionModel.findOne({ activityId: activity._id, userId: oid(userId) }).lean().exec();
    const now = Date.now();

    let reason: 'not_open' | 'closed' | 'graded' | null = null;
    if (opensAt && now < opensAt.getTime()) reason = 'not_open';
    else if (submission?.status === SubmissionStatus.GRADED) reason = 'graded';
    else if (dueAt && now > dueAt.getTime() && !activity.latePolicy.allowLate) reason = 'closed';

    const lateDays = dueAt && now > dueAt.getTime() ? Math.ceil((now - dueAt.getTime()) / DAY_MS) : 0;
    const grade = submission?.grade && submission.grade.released ? submission.grade : null;

    return {
      activity: {
        _id: activity._id.toString(),
        courseId: activity.courseId.toString(),
        sectionId: activity.sectionId.toString(),
        title: activity.title,
        instructions: activity.instructions,
        kind: activity.kind,
        category: activity.category,
        maxPoints: activity.maxPoints,
        passPercent: activity.passPercent,
        isRequired: activity.isRequired,
        submission: activity.submission,
        latePolicy: activity.latePolicy,
        allowResubmission: activity.allowResubmission,
        rubric: activity.rubric,
      },
      opensAt,
      dueAt,
      submission: submission
        ? {
            _id: submission._id.toString(),
            status: submission.status,
            reviewMode: submission.reviewMode,
            current: submission.current,
            versions: submission.history.length + 1,
            returnNote: submission.status === SubmissionStatus.RETURNED ? submission.returnNote : '',
            grade,
            gradePending: submission.status === SubmissionStatus.GRADED && !grade,
          }
        : null,
      canSubmit: reason === null,
      reason,
      latePenaltyIfNow: lateDays ? Math.min(activity.latePolicy.maxPenalty, lateDays * activity.latePolicy.penaltyPerDay) : 0,
    };
  }

  /** Permission to upload one file straight to Cloudinary, into this learner's own folder */
  async signUpload(userId: string, roles: readonly string[] | undefined, activityId: string, fileName: string) {
    const { activity } = await this.learnerContext(userId, roles, activityId);
    if (!activity.submission.allowFiles) throw new BadRequestException("This activity doesn't take files.");

    const format = extensionOf(fileName);
    const accepted = activity.submission.acceptedFormats ?? [];
    if (accepted.length && !accepted.includes(format)) {
      throw new BadRequestException(`This activity accepts ${accepted.map((item) => item.toUpperCase()).join(', ')} files.`);
    }

    const cloudName = this.config.get<string>('cloudinary.cloudName');
    const apiKey = this.config.get<string>('cloudinary.apiKey');
    const apiSecret = this.config.get<string>('cloudinary.apiSecret');
    if (!cloudName || !apiKey || !apiSecret) throw new ServiceUnavailableException('File uploads are not configured yet.');

    const resourceType = VIDEO_FORMATS.includes(format) ? 'video' : IMAGE_FORMATS.includes(format) ? 'image' : 'raw';
    const folder = `ai-bbi/submissions/${activityId}/${userId}`;
    const timestamp = Math.floor(Date.now() / 1000);
    return {
      uploadUrl: `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/upload`,
      apiKey,
      timestamp,
      signature: cloudinary.utils.api_sign_request({ folder, timestamp }, apiSecret),
      folder,
      resourceType,
      maxBytes: (resourceType === 'image' ? 10 : Number(process.env.UPLOAD_MAX_FILE_MB ?? 100)) * MB,
      chunkBytes: 20 * MB,
    };
  }

  /** Hands in work, or replaces work not yet graded. Earlier versions are kept. */
  async submit(userId: string, roles: readonly string[] | undefined, activityId: string, dto: SubmitWorkDto) {
    const { activity, opensAt, dueAt } = await this.learnerContext(userId, roles, activityId);
    const now = new Date();
    if (opensAt && now < opensAt) throw new BadRequestException('This activity has not opened yet.');

    const existing = await this.submissionModel.findOne({ activityId: activity._id, userId: oid(userId) }).exec();
    if (existing?.status === SubmissionStatus.GRADED) {
      throw new BadRequestException('This work has been graded. You can only hand it in again if your instructor returns it.');
    }
    const late = Boolean(dueAt && now > dueAt);
    if (late && !activity.latePolicy.allowLate) {
      throw new BadRequestException('The due date has passed and late work is not accepted for this activity.');
    }

    const content = this.cleanWork(activity, userId, dto);
    const lateDays = late ? Math.ceil((now.getTime() - dueAt!.getTime()) / DAY_MS) : 0;

    if (existing) {
      existing.history.push(existing.current);
      existing.current = { ...content, version: existing.current.version + 1, submittedAt: now, isLate: late, lateDays };
      existing.status = SubmissionStatus.SUBMITTED;
      existing.dueAt = dueAt;
      existing.markModified('history');
      await existing.save();
    } else {
      const cohortId = await this.learnerCohort(userId, activity.courseId);
      await this.submissionModel.create({
        activityId: activity._id,
        courseId: activity.courseId,
        userId: oid(userId),
        cohortId,
        reviewMode: !cohortId && activity.selfPacedPeerReview ? ReviewMode.PEER : ReviewMode.INSTRUCTOR,
        status: SubmissionStatus.SUBMITTED,
        current: { ...content, version: 1, submittedAt: now, isLate: late, lateDays },
        history: [],
        dueAt,
      });
    }
    return this.mine(userId, roles, activityId);
  }

  // ---------------------------------------------------------------- Staff

  /** Everything waiting for a person to mark, oldest first */
  async queue(user: AuthUser, query: GradingQueueQueryDto) {
    const manageable = await this.courseModel
      .find(await this.access.manageableCoursesFilter(user))
      .select('_id title')
      .lean()
      .exec();
    const courseTitles = new Map(manageable.map((course: any) => [course._id.toString(), course.title]));
    let courseIds = manageable.map((course: any) => course._id);
    if (query.courseId) courseIds = courseIds.filter((id: Types.ObjectId) => id.toString() === query.courseId);

    const base: Record<string, unknown> = { courseId: { $in: courseIds } };
    if (query.activityId) base.activityId = oid(query.activityId);
    if (query.cohortId) {
      const learners = await this.programmeEnrollmentModel.find({ cohortId: oid(query.cohortId) }).distinct('userId').exec();
      base.userId = { $in: learners };
    }

    const [submissions, attempts] = await Promise.all([
      query.type === 'attempt'
        ? []
        : this.submissionModel
            .find({ ...base, status: SubmissionStatus.SUBMITTED, $or: [{ reviewMode: ReviewMode.INSTRUCTOR }, { peerFallback: true }] } as any)
            .select('activityId courseId userId current.submittedAt current.isLate current.lateDays current.version peerFallback')
            .sort({ 'current.submittedAt': 1 })
            .limit(500)
            .lean()
            .exec(),
      query.type === 'submission'
        ? []
        : this.attemptModel
            .find({ ...base, status: AttemptStatus.SUBMITTED, needsMarking: true } as any)
            .select('activityId courseId userId submittedAt attemptNumber')
            .sort({ submittedAt: 1 })
            .limit(500)
            .lean()
            .exec(),
    ]);

    const activityIds = [...submissions, ...attempts].map((item: any) => item.activityId);
    const userIds = [...submissions, ...attempts].map((item: any) => item.userId);
    const [activities, people] = await Promise.all([
      this.activityModel.find({ _id: { $in: activityIds } }).select('title kind').lean().exec(),
      this.userModel.find({ _id: { $in: userIds } }).select('firstName lastName email studentId').lean().exec(),
    ]);
    const activityById = new Map(activities.map((activity: any) => [activity._id.toString(), activity]));
    const personById = new Map(people.map((person: any) => [person._id.toString(), person]));

    const items = [
      ...submissions.map((item: any) => ({
        type: 'submission' as const,
        id: item._id.toString(),
        submittedAt: item.current.submittedAt,
        isLate: item.current.isLate,
        lateDays: item.current.lateDays,
        version: item.current.version,
        peerFallback: item.peerFallback,
        activityId: item.activityId.toString(),
        courseId: item.courseId.toString(),
        userId: item.userId.toString(),
      })),
      ...attempts.map((item: any) => ({
        type: 'attempt' as const,
        id: item._id.toString(),
        submittedAt: item.submittedAt,
        isLate: false,
        lateDays: 0,
        version: item.attemptNumber,
        peerFallback: false,
        activityId: item.activityId.toString(),
        courseId: item.courseId.toString(),
        userId: item.userId.toString(),
      })),
    ]
      .sort((a, b) => new Date(a.submittedAt).getTime() - new Date(b.submittedAt).getTime())
      .map((item) => {
        const activity: any = activityById.get(item.activityId);
        const person: any = personById.get(item.userId);
        return {
          ...item,
          activityTitle: activity?.title ?? 'Activity',
          activityKind: activity?.kind ?? null,
          courseTitle: courseTitles.get(item.courseId) ?? 'Course',
          learnerName: [person?.firstName, person?.lastName].filter(Boolean).join(' ') || person?.email || 'Learner',
          learnerEmail: person?.email ?? '',
          studentId: person?.studentId ?? null,
        };
      });

    return { items, courses: manageable.map((course: any) => ({ _id: course._id, title: course.title })) };
  }

  async listForActivity(user: AuthUser, activityId: string) {
    const activity = await this.staffActivity(user, activityId);
    const submissions = await this.submissionModel
      .find({ activityId: activity._id })
      .select('-history')
      .populate('userId', 'firstName lastName email studentId')
      .sort({ 'current.submittedAt': 1 })
      .lean()
      .exec();
    return { activity: { _id: activity._id, title: activity.title, kind: activity.kind, maxPoints: activity.maxPoints, holdGrades: activity.holdGrades }, submissions };
  }

  async getForStaff(user: AuthUser, id: string) {
    const submission = await this.submissionModel.findById(id).lean().exec();
    if (!submission) throw new NotFoundException('This submission does not exist.');
    const activity = await this.staffActivity(user, submission.activityId.toString());
    const [learner, course] = await Promise.all([
      this.userModel.findById(submission.userId).select('firstName lastName email studentId').lean().exec(),
      this.courseModel.findById(submission.courseId).select('title').lean().exec(),
    ]);
    return {
      submission,
      learner,
      course,
      activity: {
        _id: activity._id,
        title: activity.title,
        kind: activity.kind,
        instructions: activity.instructions,
        maxPoints: activity.maxPoints,
        passPercent: activity.passPercent,
        rubric: activity.rubric,
        latePolicy: activity.latePolicy,
        allowResubmission: activity.allowResubmission,
        holdGrades: activity.holdGrades,
      },
    };
  }

  async grade(user: AuthUser, id: string, dto: GradeSubmissionDto) {
    const submission = await this.submissionModel.findById(id).exec();
    if (!submission) throw new NotFoundException('This submission does not exist.');
    const activity = await this.staffActivity(user, submission.activityId.toString());
    if (submission.status === SubmissionStatus.RETURNED) {
      throw new BadRequestException('This work was returned for changes. Wait for the learner to hand it in again.');
    }

    let rawPoints: number;
    let rubricScores: { criterionId: Types.ObjectId; points: number; comment: string }[] = [];
    if (activity.rubric.length) {
      const given = new Map((dto.rubricScores ?? []).map((score) => [score.criterionId, score]));
      rubricScores = activity.rubric.map((criterion) => {
        const score = given.get(criterion._id.toString());
        if (!score) throw new BadRequestException(`Score "${criterion.title}" before saving.`);
        if (score.points > criterion.maxPoints) {
          throw new BadRequestException(`"${criterion.title}" is worth at most ${criterion.maxPoints} points.`);
        }
        return { criterionId: criterion._id, points: round2(score.points), comment: score.comment?.trim() ?? '' };
      });
      rawPoints = rubricScores.reduce((sum, score) => sum + score.points, 0);
    } else {
      if (dto.points === undefined) throw new BadRequestException('Enter the marks before saving.');
      if (dto.points > activity.maxPoints) throw new BadRequestException(`This activity is marked out of ${activity.maxPoints}.`);
      rawPoints = dto.points;
    }

    const waived = dto.waivePenalty ?? submission.grade?.penaltyWaived ?? false;
    const penaltyPercent =
      submission.current.isLate && !waived
        ? Math.min(activity.latePolicy.maxPenalty, submission.current.lateDays * activity.latePolicy.penaltyPerDay)
        : 0;
    const finalPoints = round2(rawPoints * (1 - penaltyPercent / 100));
    const percent = activity.maxPoints ? Math.round((finalPoints / activity.maxPoints) * 100) : 0;
    const release = !activity.holdGrades;

    submission.grade = {
      rubricScores,
      rawPoints: round2(rawPoints),
      penaltyPercent,
      penaltyWaived: waived,
      finalPoints,
      maxPoints: activity.maxPoints,
      percent,
      passed: percent >= activity.passPercent,
      feedback: dto.feedback?.trim() ?? submission.grade?.feedback ?? '',
      gradedBy: oid(user.sub),
      gradedAt: new Date(),
      released: release,
      releasedAt: release ? new Date() : undefined,
    } as any;
    submission.status = SubmissionStatus.GRADED;
    await submission.save();

    if (release) await this.notifyGraded(submission, activity);
    return this.getForStaff(user, id);
  }

  async returnForChanges(user: AuthUser, id: string, note: string) {
    const submission = await this.submissionModel.findById(id).exec();
    if (!submission) throw new NotFoundException('This submission does not exist.');
    const activity = await this.staffActivity(user, submission.activityId.toString());
    if (!activity.allowResubmission) throw new BadRequestException("Resubmission isn't allowed for this activity.");
    if (submission.returnedCount >= 1) throw new BadRequestException('This work has already been returned once. Grade it instead.');
    if (submission.status === SubmissionStatus.RETURNED) throw new BadRequestException('This work is already with the learner.');

    submission.status = SubmissionStatus.RETURNED;
    submission.returnedCount += 1;
    submission.returnNote = note.trim();
    submission.grade = null;
    await submission.save();

    await this.notify(submission.userId, `Your work on ${activity.title} needs changes`, [
      `Your instructor returned your work on ${activity.title} with this note:`,
      note.trim(),
      'Make the changes and hand it in again.',
    ], `/activities/${activity._id}`);
    return this.getForStaff(user, id);
  }

  /** Releases every held grade for an activity: test attempts and submissions */
  async releaseAll(user: AuthUser, activityId: string) {
    const activity = await this.staffActivity(user, activityId);
    const [attempts, toRelease] = await Promise.all([
      this.attemptModel.updateMany({ activityId: activity._id, status: AttemptStatus.GRADED, released: false }, { $set: { released: true } }).exec(),
      this.submissionModel.find({ activityId: activity._id, status: SubmissionStatus.GRADED, 'grade.released': false }).exec(),
    ]);
    for (const submission of toRelease) {
      submission.grade!.released = true;
      submission.grade!.releasedAt = new Date();
      submission.markModified('grade');
      await submission.save();
      await this.notifyGraded(submission, activity);
    }
    return { released: attempts.modifiedCount + toRelease.length };
  }

  // ---------------------------------------------------------------- Helpers

  private async learnerContext(userId: string, roles: readonly string[] | undefined, activityId: string) {
    const activity = await this.activityModel.findById(activityId).exec();
    const staff = hasAnyRole(roles, STAFF_ROLES);
    if (!activity || (!activity.isPublished && !staff) || !SUBMISSION_KINDS.includes(activity.kind)) {
      throw new NotFoundException('This activity is not available.');
    }
    if (!staff && !(await this.learnerAccess.check(userId, activity.courseId.toString())).allowed) {
      throw new ForbiddenException('Enroll in this course to hand in work.');
    }
    const cohortStart = staff ? null : await this.learnerAccess.cohortStartFor(userId, activity.courseId.toString());
    return { activity, ...activityDates(activity, cohortStart) };
  }

  private async staffActivity(user: AuthUser, activityId: string): Promise<ActivityDocument> {
    const activity = await this.activityModel.findById(activityId).exec();
    if (!activity) throw new NotFoundException('This activity does not exist.');
    await this.access.assertCourse(user, activity.courseId.toString());
    return activity;
  }

  /** The cohort a learner takes this course with, if any */
  private async learnerCohort(userId: string, courseId: Types.ObjectId): Promise<Types.ObjectId | null> {
    const enrollment = await this.enrollmentModel.findOne({ userId: oid(userId), courseId }).select('source programmeEnrollmentId').lean().exec();
    if (!enrollment || enrollment.source !== EnrollmentSource.PROGRAMME || !enrollment.programmeEnrollmentId) return null;
    const programmeEnrollment = await this.programmeEnrollmentModel.findById(enrollment.programmeEnrollmentId).select('track cohortId').lean().exec();
    return programmeEnrollment?.track === ProgrammeTrack.COHORT ? programmeEnrollment.cohortId ?? null : null;
  }

  /** Checks the work against the activity's rules */
  private cleanWork(activity: ActivityDocument, userId: string, dto: SubmitWorkDto) {
    const rules = activity.submission;
    const files = dto.files ?? [];
    const links = (dto.links ?? []).map((link) => ({ url: link.url.trim(), label: link.label?.trim() ?? '' }));
    const text = dto.text?.trim() ?? '';

    if (files.length && !rules.allowFiles) throw new BadRequestException("This activity doesn't take files.");
    if (links.length && !rules.allowLinks) throw new BadRequestException("This activity doesn't take links.");
    if (text && !rules.allowText) throw new BadRequestException("This activity doesn't take written answers.");
    if (files.length > rules.maxFiles) throw new BadRequestException(`You can hand in at most ${rules.maxFiles} files.`);
    if (!files.length && !links.length && !text) throw new BadRequestException('Add a file, a link or a written answer before handing in.');

    const cloudName = this.config.get<string>('cloudinary.cloudName');
    const folder = `/ai-bbi/submissions/${activity._id}/${userId}/`;
    const accepted = rules.acceptedFormats ?? [];
    const cleanFiles = files.map((file) => {
      if (!file.url.startsWith(`https://res.cloudinary.com/${cloudName}/`) || !file.url.includes(folder)) {
        throw new BadRequestException('Upload files using the upload button on this page.');
      }
      const format = (file.format ?? extensionOf(file.name)).toLowerCase();
      if (accepted.length && format && !accepted.includes(format)) {
        throw new BadRequestException(`"${file.name}" isn't an accepted file type for this activity.`);
      }
      return { url: file.url, name: file.name.trim(), sizeBytes: file.sizeBytes, format };
    });

    return { files: cleanFiles, links, text };
  }

  private async notifyGraded(submission: SubmissionDocument, activity: ActivityDocument) {
    const grade = submission.grade!;
    await this.notify(submission.userId, `Your work on ${activity.title} has been graded`, [
      `You scored ${grade.finalPoints} out of ${grade.maxPoints} (${grade.percent}%) on ${activity.title}.`,
      ...(grade.penaltyPercent ? [`This includes a ${grade.penaltyPercent}% late penalty.`] : []),
      ...(grade.feedback ? ['Your instructor left feedback for you.'] : []),
    ], `/activities/${activity._id}`);
  }

  private async notify(userId: Types.ObjectId, subject: string, paragraphs: string[], path: string) {
    await this.notifications.notify({
      userIds: [userId],
      type: subject.includes('needs changes') ? 'work_returned' : 'grade_released',
      title: subject,
      body: paragraphs[0] ?? '',
      link: path,
      email: { subject, paragraphs, actionLabel: 'Open the activity' },
    });
  }
}
