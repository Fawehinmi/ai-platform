import { BadRequestException, ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CourseAccessService } from '../access/course-access.service';
import { AuthUser } from '../auth/auth-user';
import { CohortAccessService } from '../class-sessions/cohort-access.service';
import { Cohort } from '../cohorts/cohort.schema';
import { Course } from '../courses/course.schema';
import { NotificationsService } from '../notifications/notifications.service';
import { Programme } from '../programmes/programme.schema';
import { UserRole } from '../users/roles';
import { User } from '../users/users.schema';
import { DiscussionReply, DiscussionReplyDocument } from './discussion-reply.schema';
import { DiscussionReport, DiscussionReportDocument, ReportReason, ReportStatus } from './discussion-report.schema';
import { DiscussionSpace, DiscussionThread, DiscussionThreadDocument } from './discussion-thread.schema';
import { CreateReportDto, ResolveReportDto } from './discussion-reports.dto';
import { DiscussionsService } from './discussions.service';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(id);
const AUTO_HIDE_AFTER = 3;
const AUTO_HIDE_REASON = 'Hidden after several reports while staff review it.';
const MAX_REPORTS_PER_HOUR = 10;

export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  spam: 'Spam or advertising',
  abuse: 'Abusive or unkind',
  off_topic: 'Off topic',
  cheating: 'Sharing answers to graded work',
  other: 'Something else',
};

function excerpt(text: string, length = 240): string {
  const plain = text.replace(/```[\s\S]*?```/g, ' [code] ').replace(/\s+/g, ' ').trim();
  return plain.length > length ? `${plain.slice(0, length)}...` : plain;
}

@Injectable()
export class DiscussionReportsService {
  constructor(
    @InjectModel(DiscussionReport.name) private readonly reportModel: Model<DiscussionReportDocument>,
    @InjectModel(DiscussionThread.name) private readonly threadModel: Model<DiscussionThreadDocument>,
    @InjectModel(DiscussionReply.name) private readonly replyModel: Model<DiscussionReplyDocument>,
    @InjectModel(Course.name) private readonly courseModel: Model<any>,
    @InjectModel(Cohort.name) private readonly cohortModel: Model<any>,
    @InjectModel(Programme.name) private readonly programmeModel: Model<any>,
    @InjectModel(User.name) private readonly userModel: Model<any>,
    private readonly discussions: DiscussionsService,
    private readonly access: CourseAccessService,
    private readonly cohortAccess: CohortAccessService,
    private readonly notifications: NotificationsService,
  ) {}

  async report(user: AuthUser, dto: CreateReportDto) {
    const thread = await this.threadModel.findById(dto.threadId).exec();
    if (!thread) throw new NotFoundException('This thread does not exist.');
    await this.discussions.spaceAccess(user, thread.space, thread.courseId?.toString(), thread.cohortId?.toString());

    let authorId = thread.authorId;
    let reply: DiscussionReplyDocument | null = null;
    if (dto.replyId) {
      reply = await this.replyModel.findOne({ _id: oid(dto.replyId), threadId: thread._id }).exec();
      if (!reply) throw new NotFoundException('That reply is not in this thread.');
      authorId = reply.authorId;
    }
    if (authorId.toString() === user.sub) throw new BadRequestException("You can't report your own post. Edit or delete it instead.");

    const recent = await this.reportModel.countDocuments({ reporterId: oid(user.sub), createdAt: { $gt: new Date(Date.now() - 60 * 60 * 1000) } }).exec();
    if (recent >= MAX_REPORTS_PER_HOUR) throw new HttpException("You've sent a lot of reports this hour. Staff will look at them soon.", HttpStatus.TOO_MANY_REQUESTS);

    try {
      await this.reportModel.create({
        threadId: thread._id,
        replyId: reply?._id ?? null,
        courseId: thread.courseId ?? null,
        cohortId: thread.cohortId ?? null,
        reporterId: oid(user.sub),
        reason: dto.reason,
        note: dto.note?.trim() ?? '',
      });
    } catch (error) {
      if ((error as { code?: number }).code === 11000) return { reported: true, alreadyReported: true };
      throw error;
    }

    const open = await this.reportModel.countDocuments({ threadId: thread._id, replyId: reply?._id ?? null, status: ReportStatus.OPEN }).exec();

    // Several people reporting the same post hides it until staff decide
    if (open >= AUTO_HIDE_AFTER) {
      if (reply && !reply.hidden) {
        reply.hidden = true;
        reply.hiddenReason = AUTO_HIDE_REASON;
        reply.hiddenBy = null;
        await reply.save();
      } else if (!reply && !thread.hidden) {
        thread.hidden = true;
        thread.hiddenReason = AUTO_HIDE_REASON;
        thread.hiddenBy = null;
        await thread.save();
      }
    }

    if (open === 1) {
      await this.notifications.notify({
        userIds: await this.moderators(thread),
        type: 'post_reported',
        title: `A post was reported: ${thread.title}`,
        body: REPORT_REASON_LABELS[dto.reason],
        link: '/admin/reports',
      });
    }
    return { reported: true, alreadyReported: false };
  }

  /** Reported posts in the spaces this person moderates, one entry per post */
  async listForStaff(user: AuthUser, status: ReportStatus = ReportStatus.OPEN) {
    const filter: Record<string, unknown> = { status };
    if (!this.access.isAdmin(user)) {
      const [courseIds, cohortIds] = await Promise.all([
        this.courseModel.find(await this.access.manageableCoursesFilter(user)).distinct('_id').exec(),
        this.cohortAccess.manageableCohortIds(user),
      ]);
      filter.$or = [{ courseId: { $in: courseIds } }, ...(cohortIds === 'all' ? [{ cohortId: { $ne: null } }] : [{ cohortId: { $in: cohortIds } }])];
    }
    const reports = await this.reportModel.find(filter as any).sort({ createdAt: 1 }).limit(500).lean().exec();

    const threads = await this.threadModel.find({ _id: { $in: reports.map((report) => report.threadId) } }).lean().exec();
    const replies = await this.replyModel.find({ _id: { $in: reports.filter((report) => report.replyId).map((report) => report.replyId) } }).lean().exec();
    const people = await this.userModel
      .find({ _id: { $in: [...reports.map((report) => report.reporterId), ...threads.map((thread) => thread.authorId), ...replies.map((reply) => reply.authorId)] } })
      .select('firstName lastName email')
      .lean()
      .exec();
    const threadById = new Map(threads.map((thread) => [thread._id.toString(), thread]));
    const replyById = new Map(replies.map((reply) => [reply._id.toString(), reply]));
    const personById = new Map(people.map((person: any) => [person._id.toString(), person]));
    const name = (id?: Types.ObjectId) => {
      const person: any = id ? personById.get(id.toString()) : null;
      return person ? [person.firstName, person.lastName].filter(Boolean).join(' ') || person.email : 'Former member';
    };

    const groups = new Map<string, any>();
    for (const report of reports) {
      const key = `${report.threadId}:${report.replyId ?? ''}`;
      const thread: any = threadById.get(report.threadId.toString());
      if (!thread) continue;
      const reply: any = report.replyId ? replyById.get(report.replyId.toString()) : null;
      if (report.replyId && !reply) continue;
      const post = reply ?? thread;
      if (!groups.has(key)) {
        groups.set(key, {
          id: report._id,
          threadId: thread._id,
          replyId: reply?._id ?? null,
          threadTitle: thread.title,
          isReply: Boolean(reply),
          excerpt: excerpt(post.body),
          authorName: name(post.authorId),
          hidden: post.hidden,
          hiddenAutomatically: post.hidden && !post.hiddenBy,
          space: thread.space,
          link: `/admin/discussions/${thread._id}${reply ? `#reply-${reply._id}` : ''}`,
          firstReportedAt: report.createdAt,
          reports: [],
        });
      }
      groups.get(key).reports.push({
        reason: report.reason,
        reasonLabel: REPORT_REASON_LABELS[report.reason],
        note: report.note,
        reporterName: name(report.reporterId),
        createdAt: report.createdAt,
      });
    }
    return { items: [...groups.values()] };
  }

  /** Hides the post, or dismisses the reports. Either way every open report on that post is closed. */
  async resolve(user: AuthUser, reportId: string, dto: ResolveReportDto) {
    const report = await this.reportModel.findById(reportId).lean().exec();
    if (!report) throw new NotFoundException('This report does not exist.');
    const thread = await this.threadModel.findById(report.threadId).exec();
    if (!thread) throw new NotFoundException('The reported thread no longer exists.');
    const access = await this.discussions.spaceAccess(user, thread.space, thread.courseId?.toString(), thread.cohortId?.toString());
    if (!access.moderator) throw new ForbiddenException('Only staff of this discussion can act on reports.');

    if (dto.action === 'hide') {
      const reason = dto.reason?.trim() || 'Hidden by staff after a report.';
      if (report.replyId) await this.discussions.moderateReply(user, report.replyId.toString(), { hidden: true, reason });
      else await this.discussions.moderateThread(user, thread._id.toString(), { hidden: true, reason });
    } else {
      // Restore a post that was hidden automatically
      if (report.replyId) {
        await this.replyModel.updateOne({ _id: report.replyId, hidden: true, hiddenBy: null }, { $set: { hidden: false, hiddenReason: '' } }).exec();
      } else {
        await this.threadModel.updateOne({ _id: thread._id, hidden: true, hiddenBy: null }, { $set: { hidden: false, hiddenReason: '' } }).exec();
      }
    }

    await this.reportModel
      .updateMany(
        { threadId: report.threadId, replyId: report.replyId ?? null, status: ReportStatus.OPEN },
        { $set: { status: dto.action === 'hide' ? ReportStatus.RESOLVED : ReportStatus.DISMISSED, resolvedBy: oid(user.sub), resolvedAt: new Date() } },
      )
      .exec();
    return { resolved: true };
  }

  /** Staff who look after the space where the post is */
  private async moderators(thread: DiscussionThreadDocument): Promise<Types.ObjectId[]> {
    let ids: Types.ObjectId[] = [];
    if (thread.space === DiscussionSpace.COURSE && thread.courseId) {
      const course = await this.courseModel.findById(thread.courseId).select('instructors programmeId').lean().exec();
      const programme = course?.programmeId ? await this.programmeModel.findById(course.programmeId).select('coordinators').lean().exec() : null;
      ids = [...(course?.instructors ?? []), ...(programme?.coordinators ?? [])];
    } else if (thread.cohortId) {
      const cohort = await this.cohortModel.findById(thread.cohortId).select('coordinators programmeId').lean().exec();
      const programme = cohort?.programmeId ? await this.programmeModel.findById(cohort.programmeId).select('coordinators').lean().exec() : null;
      ids = [...(cohort?.coordinators ?? []), ...(programme?.coordinators ?? [])];
    }
    if (ids.length) return ids;
    return this.userModel.find({ roles: { $in: [UserRole.ADMIN, UserRole.SUPER_ADMIN] } }).distinct('_id').exec();
  }
}
