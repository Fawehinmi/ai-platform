import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CourseAccessService } from '../access/course-access.service';
import { AuthUser } from '../auth/auth-user';
import { LearnerAccessService } from '../learner-access/learner-access.service';
import { MailService } from '../mailer/mail.service';
import { NotificationsService } from '../notifications/notifications.service';
import { User } from '../users/users.schema';
import { Activity, ActivityDocument, SUBMISSION_KINDS } from './activity.schema';
import { CompletePeerReviewDto } from './peer-reviews.dto';
import { PeerReview, PeerReviewDocument, PeerReviewStatus } from './peer-review.schema';
import { ReviewMode, Submission, SubmissionDocument, SubmissionStatus } from './submission.schema';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(id);
const DAY_MS = 24 * 60 * 60 * 1000;
const round2 = (value: number) => Math.round(value * 100) / 100;

const REQUIRED = Math.max(1, Number(process.env.PEER_REVIEWS_REQUIRED ?? 2));
const TASK_DAYS = Math.max(1, Number(process.env.PEER_REVIEW_TASK_DAYS ?? 3));
const FALLBACK_DAYS = Math.max(1, Number(process.env.PEER_REVIEW_FALLBACK_DAYS ?? 14));
/** Learners may review a few extra projects to help classmates */
const MAX_REVIEWS_PER_LEARNER = REQUIRED + 3;

@Injectable()
export class PeerReviewsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PeerReviewsService.name);
  private timer?: NodeJS.Timeout;
  private starter?: NodeJS.Timeout;

  constructor(
    @InjectModel(PeerReview.name) private readonly reviewModel: Model<PeerReviewDocument>,
    @InjectModel(Submission.name) private readonly submissionModel: Model<SubmissionDocument>,
    @InjectModel(Activity.name) private readonly activityModel: Model<ActivityDocument>,
    @InjectModel(User.name) private readonly userModel: Model<any>,
    private readonly learnerAccess: LearnerAccessService,
    private readonly access: CourseAccessService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit() {
    if (process.env.PEER_REVIEW_SWEEP_ENABLED === 'false') return;
    this.starter = setTimeout(() => this.sweep(), 90_000);
    this.timer = setInterval(() => this.sweep(), 60 * 60 * 1000);
  }

  onModuleDestroy() {
    if (this.starter) clearTimeout(this.starter);
    if (this.timer) clearInterval(this.timer);
  }

  // ---------------------------------------------------------------- Learners

  /** Where the learner stands: their review tasks and the reviews they've received */
  async overview(userId: string, activityId: string) {
    const activity = await this.learnerActivity(userId, activityId);
    const mine = await this.submissionModel.findOne({ activityId: activity._id, userId: oid(userId) }).lean().exec();
    await this.expireStale({ activityId: activity._id, reviewerId: oid(userId) });

    const tasks = await this.reviewModel.find({ activityId: activity._id, reviewerId: oid(userId) }).sort({ assignedAt: 1 }).lean().exec();
    const received = mine
      ? await this.reviewModel
          .find({ submissionId: mine._id, status: PeerReviewStatus.COMPLETED, version: mine.current.version })
          .sort({ completedAt: 1 })
          .lean()
          .exec()
      : [];
    const open = tasks.find((task) => task.status === PeerReviewStatus.ASSIGNED) ?? null;
    const completedByMe = tasks.filter((task) => task.status === PeerReviewStatus.COMPLETED).length;

    return {
      participating: mine?.reviewMode === ReviewMode.PEER,
      required: REQUIRED,
      completedByMe,
      canReviewMore: completedByMe < MAX_REVIEWS_PER_LEARNER,
      openTaskId: open?._id.toString() ?? null,
      openTaskExpiresAt: open?.expiresAt ?? null,
      receivedCount: received.length,
      peerFallback: Boolean(mine?.peerFallback),
      // Anonymous: no reviewer details
      received: received.map((review) => ({
        rubricScores: review.rubricScores,
        points: review.points,
        comment: review.comment,
        completedAt: review.completedAt,
      })),
    };
  }

  /** Gives the learner a classmate's project to review, or their current one */
  async requestTask(userId: string, activityId: string) {
    const activity = await this.learnerActivity(userId, activityId);
    const mine = await this.submissionModel.findOne({ activityId: activity._id, userId: oid(userId) }).lean().exec();
    if (!mine || mine.reviewMode !== ReviewMode.PEER) {
      throw new BadRequestException('Hand in your own project first. Then you can review your classmates.');
    }

    await this.expireStale({ activityId: activity._id, reviewerId: oid(userId) });
    const open = await this.reviewModel.findOne({ activityId: activity._id, reviewerId: oid(userId), status: PeerReviewStatus.ASSIGNED }).exec();
    if (open) return { taskId: open._id.toString() };

    const done = await this.reviewModel.countDocuments({ activityId: activity._id, reviewerId: oid(userId), status: PeerReviewStatus.COMPLETED }).exec();
    if (done >= MAX_REVIEWS_PER_LEARNER) return { taskId: null, message: "You've reviewed plenty of projects. Thank you." };

    const reviewed = await this.reviewModel.find({ activityId: activity._id, reviewerId: oid(userId) }).distinct('submissionId').exec();
    const candidates = await this.submissionModel
      .find({
        activityId: activity._id,
        reviewMode: ReviewMode.PEER,
        status: SubmissionStatus.SUBMITTED,
        peerFallback: false,
        userId: { $ne: oid(userId) },
        _id: { $nin: reviewed },
      })
      .select('_id userId current.version current.submittedAt')
      .lean()
      .exec();
    if (candidates.length === 0) {
      return { taskId: null, message: 'No projects need reviewing right now. Check back in a day or two.' };
    }

    // Count reviews that are finished or still in progress, so work is spread evenly
    const now = new Date();
    const counts = await this.reviewModel
      .aggregate<{ _id: Types.ObjectId; count: number }>([
        {
          $match: {
            submissionId: { $in: candidates.map((candidate) => candidate._id) },
            $or: [{ status: PeerReviewStatus.COMPLETED }, { status: PeerReviewStatus.ASSIGNED, expiresAt: { $gt: now } }],
          },
        },
        { $group: { _id: '$submissionId', count: { $sum: 1 } } },
      ])
      .exec();
    const countBy = new Map(counts.map((row) => [row._id.toString(), row.count]));
    const pick = candidates
      .filter((candidate) => (countBy.get(candidate._id.toString()) ?? 0) < REQUIRED)
      .sort(
        (a, b) =>
          (countBy.get(a._id.toString()) ?? 0) - (countBy.get(b._id.toString()) ?? 0) ||
          new Date(a.current.submittedAt).getTime() - new Date(b.current.submittedAt).getTime(),
      )[0];
    if (!pick) return { taskId: null, message: 'Every project already has enough reviewers. Check back in a day or two.' };

    try {
      const task = await this.reviewModel.create({
        submissionId: pick._id,
        activityId: activity._id,
        courseId: activity.courseId,
        reviewerId: oid(userId),
        revieweeId: pick.userId,
        version: pick.current.version,
        status: PeerReviewStatus.ASSIGNED,
        assignedAt: now,
        expiresAt: new Date(now.getTime() + TASK_DAYS * DAY_MS),
      });
      return { taskId: task._id.toString() };
    } catch (error) {
      if ((error as { code?: number }).code === 11000) return this.requestTask(userId, activityId);
      throw error;
    }
  }

  /** The project to review, without the author's name */
  async getTask(userId: string, taskId: string) {
    const task = await this.ownTask(userId, taskId);
    const [submission, activity] = await Promise.all([
      this.submissionModel.findById(task.submissionId).lean().exec(),
      this.activityModel.findById(task.activityId).lean().exec(),
    ]);
    if (!submission || !activity) throw new NotFoundException('This project is no longer available.');
    return {
      task: {
        _id: task._id.toString(),
        status: task.status,
        expiresAt: task.expiresAt,
        rubricScores: task.rubricScores,
        points: task.points,
        comment: task.comment,
      },
      activity: {
        _id: activity._id.toString(),
        title: activity.title,
        instructions: activity.instructions,
        maxPoints: activity.maxPoints,
        rubric: activity.rubric,
      },
      work: { files: submission.current.files, links: submission.current.links, text: submission.current.text },
    };
  }

  async completeTask(userId: string, taskId: string, dto: CompletePeerReviewDto) {
    const task = await this.ownTask(userId, taskId);
    if (task.status === PeerReviewStatus.COMPLETED) throw new BadRequestException("You've already handed in this review.");
    if (task.status === PeerReviewStatus.EXPIRED || task.expiresAt < new Date()) {
      throw new BadRequestException('This review task expired. Ask for another project to review.');
    }
    const activity = await this.activityModel.findById(task.activityId).exec();
    if (!activity) throw new NotFoundException('This activity no longer exists.');

    const { rubricScores, points } = this.score(activity, dto);
    task.rubricScores = rubricScores as any;
    task.points = points;
    task.comment = dto.comment.trim();
    task.status = PeerReviewStatus.COMPLETED;
    task.completedAt = new Date();
    await task.save();

    await this.gradeIfReady(task.submissionId, activity);
    return this.overview(userId, task.activityId.toString());
  }

  // ---------------------------------------------------------------- Staff

  /** Every review of a submission, with reviewer names */
  async forSubmission(user: AuthUser, submissionId: string) {
    const submission = await this.submissionModel.findById(submissionId).select('activityId courseId current.version').lean().exec();
    if (!submission) throw new NotFoundException('This submission does not exist.');
    await this.access.assertCourse(user, submission.courseId.toString());
    const reviews = await this.reviewModel
      .find({ submissionId: submission._id })
      .populate('reviewerId', 'firstName lastName email')
      .sort({ assignedAt: 1 })
      .lean()
      .exec();
    const completed = reviews.filter((review) => review.status === PeerReviewStatus.COMPLETED && review.version === submission.current.version);
    const scores = completed.map((review) => review.points ?? 0);
    const activity = await this.activityModel.findById(submission.activityId).select('maxPoints').lean().exec();
    const spread = scores.length >= 2 && activity?.maxPoints ? ((Math.max(...scores) - Math.min(...scores)) / activity.maxPoints) * 100 : 0;
    return { reviews, reviewsDisagree: spread > 30 };
  }

  // ---------------------------------------------------------------- Grading and housekeeping

  /** With enough reviews of the current version, the project gets the average */
  private async gradeIfReady(submissionId: Types.ObjectId, activity: ActivityDocument) {
    const submission = await this.submissionModel.findById(submissionId).exec();
    if (!submission || submission.status !== SubmissionStatus.SUBMITTED || submission.reviewMode !== ReviewMode.PEER || submission.peerFallback) return;

    const reviews = await this.reviewModel
      .find({ submissionId, status: PeerReviewStatus.COMPLETED, version: submission.current.version })
      .lean()
      .exec();
    if (reviews.length < REQUIRED) return;

    let rubricScores: { criterionId: Types.ObjectId; points: number; comment: string }[] = [];
    let rawPoints: number;
    if (activity.rubric.length) {
      rubricScores = activity.rubric.map((criterion) => {
        const given = reviews.map(
          (review) => review.rubricScores.find((score: any) => score.criterionId.toString() === criterion._id.toString())?.points ?? 0,
        );
        return { criterionId: criterion._id, points: round2(given.reduce((sum, value) => sum + value, 0) / given.length), comment: '' };
      });
      rawPoints = rubricScores.reduce((sum, score) => sum + score.points, 0);
    } else {
      rawPoints = reviews.reduce((sum, review) => sum + (review.points ?? 0), 0) / reviews.length;
    }

    const finalPoints = round2(rawPoints);
    const percent = activity.maxPoints ? Math.round((finalPoints / activity.maxPoints) * 100) : 0;
    const release = !activity.holdGrades;

    const graded = await this.submissionModel
      .findOneAndUpdate(
        { _id: submissionId, status: SubmissionStatus.SUBMITTED, peerFallback: false },
        {
          $set: {
            status: SubmissionStatus.GRADED,
            grade: {
              rubricScores,
              rawPoints: finalPoints,
              penaltyPercent: 0,
              penaltyWaived: false,
              finalPoints,
              maxPoints: activity.maxPoints,
              percent,
              passed: percent >= activity.passPercent,
              feedback: `Reviewed by ${reviews.length} classmates. Their comments are below.`,
              gradedAt: new Date(),
              released: release,
              releasedAt: release ? new Date() : undefined,
            },
          },
        },
        { new: true },
      )
      .exec();

    if (graded && release) {
      const summary = `${reviews.length} classmates reviewed your project. You scored ${finalPoints} out of ${activity.maxPoints} (${percent}%).`;
      await this.notifications.notify({
        userIds: [graded.userId],
        type: 'peer_review_received',
        title: `Your project ${activity.title} has been reviewed`,
        body: summary,
        link: `/activities/${activity._id}`,
        email: { paragraphs: [summary, 'Read their comments on the activity page.'], actionLabel: 'See your reviews' },
      });
    }
  }

  /** Lapses stale review tasks and sends overdue projects to instructors */
  async sweep() {
    try {
      const now = new Date();
      const expired = await this.reviewModel
        .updateMany({ status: PeerReviewStatus.ASSIGNED, expiresAt: { $lt: now } }, { $set: { status: PeerReviewStatus.EXPIRED } })
        .exec();
      const fallback = await this.submissionModel
        .updateMany(
          {
            reviewMode: ReviewMode.PEER,
            status: SubmissionStatus.SUBMITTED,
            peerFallback: false,
            'current.submittedAt': { $lt: new Date(now.getTime() - FALLBACK_DAYS * DAY_MS) },
          },
          { $set: { peerFallback: true } },
        )
        .exec();
      if (expired.modifiedCount || fallback.modifiedCount) {
        this.logger.log(`Peer review: ${expired.modifiedCount} task(s) lapsed, ${fallback.modifiedCount} project(s) sent to instructors`);
      }
    } catch (error) {
      this.logger.error(`Peer review check failed: ${(error as Error).message}`);
    }
  }

  // ---------------------------------------------------------------- Helpers

  private async learnerActivity(userId: string, activityId: string): Promise<ActivityDocument> {
    const activity = await this.activityModel.findById(activityId).exec();
    if (!activity || !activity.isPublished || !SUBMISSION_KINDS.includes(activity.kind)) {
      throw new NotFoundException('This activity is not available.');
    }
    if (!(await this.learnerAccess.check(userId, activity.courseId.toString())).allowed) {
      throw new ForbiddenException('Enroll in this course to take part in peer review.');
    }
    return activity;
  }

  private async ownTask(userId: string, taskId: string): Promise<PeerReviewDocument> {
    const task = await this.reviewModel.findById(taskId).exec();
    if (!task || task.reviewerId.toString() !== userId) throw new NotFoundException('This review task does not exist.');
    return task;
  }

  private async expireStale(filter: Record<string, unknown>) {
    await this.reviewModel
      .updateMany({ ...filter, status: PeerReviewStatus.ASSIGNED, expiresAt: { $lt: new Date() } } as any, { $set: { status: PeerReviewStatus.EXPIRED } })
      .exec();
  }

  private score(activity: ActivityDocument, dto: CompletePeerReviewDto) {
    if (activity.rubric.length) {
      const given = new Map((dto.rubricScores ?? []).map((score) => [score.criterionId, score]));
      const rubricScores = activity.rubric.map((criterion) => {
        const score = given.get(criterion._id.toString());
        if (!score) throw new BadRequestException(`Score "${criterion.title}" before handing in your review.`);
        if (score.points > criterion.maxPoints) throw new BadRequestException(`"${criterion.title}" is worth at most ${criterion.maxPoints} points.`);
        return { criterionId: criterion._id, points: round2(score.points), comment: score.comment?.trim() ?? '' };
      });
      return { rubricScores, points: round2(rubricScores.reduce((sum, score) => sum + score.points, 0)) };
    }
    if (dto.points === undefined) throw new BadRequestException('Give the project a mark before handing in your review.');
    if (dto.points > activity.maxPoints) throw new BadRequestException(`This project is marked out of ${activity.maxPoints}.`);
    return { rubricScores: [], points: round2(dto.points) };
  }
}
