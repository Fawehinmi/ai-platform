import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CourseAccessService } from '../access/course-access.service';
import { AuthUser } from '../auth/auth-user';
import { CohortAccessService } from '../class-sessions/cohort-access.service';
import { Cohort } from '../cohorts/cohort.schema';
import { Course } from '../courses/course.schema';
import { NotificationsService } from '../notifications/notifications.service';
import { Programme } from '../programmes/programme.schema';
import { User } from '../users/users.schema';
import { DiscussionReply } from './discussion-reply.schema';
import { DiscussionSpace, DiscussionThread, ThreadKind } from './discussion-thread.schema';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(id);
const HOUR_MS = 60 * 60 * 1000;
const PAGE_SIZE = 25;

function excerpt(markdown: string, length = 160): string {
  const plain = markdown.replace(/```[\s\S]*?```/g, ' [code] ').replace(/[#>*_~`]/g, '').replace(/\s+/g, ' ').trim();
  return plain.length > length ? `${plain.slice(0, length)}...` : plain;
}

export interface StaffListQuery {
  courseId?: string;
  cohortId?: string;
  filter?: 'unanswered' | 'all';
  page?: number;
}

/** Staff side of discussions: who looks after a space, the staff list, and reminders about unanswered questions */
@Injectable()
export class DiscussionStaffService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DiscussionStaffService.name);
  private timer?: NodeJS.Timeout;
  private starter?: NodeJS.Timeout;

  constructor(
    @InjectModel(DiscussionThread.name) private readonly threadModel: Model<any>,
    @InjectModel(DiscussionReply.name) private readonly replyModel: Model<any>,
    @InjectModel(Course.name) private readonly courseModel: Model<any>,
    @InjectModel(Cohort.name) private readonly cohortModel: Model<any>,
    @InjectModel(Programme.name) private readonly programmeModel: Model<any>,
    @InjectModel(User.name) private readonly userModel: Model<any>,
    private readonly access: CourseAccessService,
    private readonly cohortAccess: CohortAccessService,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit() {
    if (process.env.DISCUSSION_NUDGES_ENABLED === 'false') return;
    this.starter = setTimeout(() => this.nudge(), 150_000);
    this.timer = setInterval(() => this.nudge(), HOUR_MS);
  }

  onModuleDestroy() {
    if (this.starter) clearTimeout(this.starter);
    if (this.timer) clearInterval(this.timer);
  }

  /** Instructors and coordinators who look after a space (admins are not included) */
  async staffFor(thread: { space: DiscussionSpace; courseId?: Types.ObjectId | null; cohortId?: Types.ObjectId | null }): Promise<Types.ObjectId[]> {
    const ids: Types.ObjectId[] = [];
    if (thread.space === DiscussionSpace.COURSE && thread.courseId) {
      const course = await this.courseModel.findById(thread.courseId).select('instructors programmeId').lean().exec();
      ids.push(...(course?.instructors ?? []));
      if (course?.programmeId) {
        const programme = await this.programmeModel.findById(course.programmeId).select('coordinators').lean().exec();
        ids.push(...(programme?.coordinators ?? []));
      }
    } else if (thread.cohortId) {
      const cohort = await this.cohortModel.findById(thread.cohortId).select('coordinators programmeId').lean().exec();
      ids.push(...(cohort?.coordinators ?? []));
      if (cohort?.programmeId) {
        const [programme, instructors] = await Promise.all([
          this.programmeModel.findById(cohort.programmeId).select('coordinators').lean().exec(),
          this.courseModel.find({ programmeId: cohort.programmeId }).distinct('instructors').exec(),
        ]);
        ids.push(...(programme?.coordinators ?? []), ...instructors);
      }
    }
    return [...new Map(ids.map((id) => [id.toString(), id])).values()];
  }

  /** Courses and cohorts this person looks after, for the filters */
  async spaces(user: AuthUser) {
    const [courses, cohortIds] = await Promise.all([
      this.courseModel.find(await this.access.manageableCoursesFilter(user)).select('title').sort({ title: 1 }).lean().exec(),
      this.cohortAccess.manageableCohortIds(user),
    ]);
    const cohorts = await this.cohortModel
      .find(cohortIds === 'all' ? {} : { _id: { $in: cohortIds } })
      .select('name')
      .sort({ startDate: -1 })
      .lean()
      .exec();
    return { courses, cohorts };
  }

  async list(user: AuthUser, query: StaffListQuery) {
    const conditions: Record<string, unknown>[] = [await this.scope(user)];
    if (query.courseId) conditions.push({ space: DiscussionSpace.COURSE, courseId: oid(query.courseId) });
    if (query.cohortId) conditions.push({ space: DiscussionSpace.COHORT, cohortId: oid(query.cohortId) });
    const unanswered = { kind: ThreadKind.QUESTION, acceptedReplyId: null, hidden: false };

    const filter = { $and: query.filter === 'all' ? conditions : [...conditions, unanswered] };
    const page = query.page ?? 1;
    const [threads, total, unansweredCount] = await Promise.all([
      this.threadModel
        .find(filter as any)
        .sort(query.filter === 'all' ? { lastActivityAt: -1 } : { createdAt: 1 })
        .skip((page - 1) * PAGE_SIZE)
        .limit(PAGE_SIZE)
        .lean()
        .exec(),
      this.threadModel.countDocuments(filter as any).exec(),
      this.threadModel.countDocuments({ $and: [...conditions, unanswered] } as any).exec(),
    ]);

    const ids = threads.map((thread: any) => thread._id);
    const [staffReplied, people, courses, cohorts] = await Promise.all([
      this.replyModel.find({ threadId: { $in: ids }, staffLabel: { $ne: null } }).distinct('threadId').exec(),
      this.userModel.find({ _id: { $in: threads.map((thread: any) => thread.authorId) } }).select('firstName lastName email').lean().exec(),
      this.courseModel.find({ _id: { $in: threads.map((thread: any) => thread.courseId).filter(Boolean) } }).select('title').lean().exec(),
      this.cohortModel.find({ _id: { $in: threads.map((thread: any) => thread.cohortId).filter(Boolean) } }).select('name').lean().exec(),
    ]);
    const replied = new Set(staffReplied.map((id: Types.ObjectId) => id.toString()));
    const personById = new Map(people.map((person: any) => [person._id.toString(), person]));
    const courseById = new Map(courses.map((course: any) => [course._id.toString(), course.title]));
    const cohortById = new Map(cohorts.map((cohort: any) => [cohort._id.toString(), cohort.name]));

    return {
      total,
      unansweredCount,
      page,
      pageSize: PAGE_SIZE,
      items: threads.map((thread: any) => {
        const person: any = personById.get(thread.authorId.toString());
        return {
          _id: thread._id,
          space: thread.space,
          spaceLabel:
            thread.space === DiscussionSpace.COURSE
              ? courseById.get(thread.courseId?.toString()) ?? 'Course'
              : `${cohortById.get(thread.cohortId?.toString()) ?? 'Cohort'} cohort`,
          courseId: thread.courseId,
          cohortId: thread.cohortId,
          kind: thread.kind,
          title: thread.title,
          excerpt: excerpt(thread.body),
          author: person ? [person.firstName, person.lastName].filter(Boolean).join(' ') || person.email : 'Former member',
          staffLabel: thread.staffLabel,
          replyCount: thread.replyCount,
          answered: Boolean(thread.acceptedReplyId),
          staffReplied: replied.has(thread._id.toString()),
          pinned: thread.pinned,
          locked: thread.locked,
          hidden: thread.hidden,
          createdAt: thread.createdAt,
          lastActivityAt: thread.lastActivityAt,
        };
      }),
    };
  }

  /** One reminder to staff about questions still waiting after a day */
  async nudge() {
    try {
      const now = Date.now();
      const waiting = await this.threadModel
        .find({
          kind: ThreadKind.QUESTION,
          acceptedReplyId: null,
          hidden: false,
          staffNudgedAt: null,
          createdAt: { $lte: new Date(now - 24 * HOUR_MS), $gte: new Date(now - 7 * 24 * HOUR_MS) },
        })
        .limit(200)
        .lean()
        .exec();
      let sent = 0;
      for (const thread of waiting as any[]) {
        const claimed = await this.threadModel.updateOne({ _id: thread._id, staffNudgedAt: null }, { $set: { staffNudgedAt: new Date() } }).exec();
        if (claimed.modifiedCount !== 1) continue;
        if (await this.replyModel.exists({ threadId: thread._id, staffLabel: { $ne: null } }).exec()) continue;
        const staff = (await this.staffFor(thread)).filter((id) => id.toString() !== thread.authorId.toString());
        if (!staff.length) continue;
        await this.notifications.notify({
          userIds: staff,
          type: 'question_unanswered',
          title: `Still waiting after a day: ${thread.title}`,
          body: `${thread.replyCount} repl${thread.replyCount === 1 ? 'y' : 'ies'} so far, none from staff.`,
          link: `/admin/discussions/${thread._id}`,
        });
        sent += 1;
      }
      if (sent) this.logger.log(`Reminded staff about ${sent} unanswered question(s)`);
    } catch (error) {
      this.logger.error(`Unanswered question reminders failed: ${(error as Error).message}`);
    }
  }

  private async scope(user: AuthUser): Promise<Record<string, unknown>> {
    if (this.access.isAdmin(user)) return {};
    const [courseIds, cohortIds] = await Promise.all([
      this.courseModel.find(await this.access.manageableCoursesFilter(user)).distinct('_id').exec(),
      this.cohortAccess.manageableCohortIds(user),
    ]);
    return {
      $or: [
        { space: DiscussionSpace.COURSE, courseId: { $in: courseIds } },
        cohortIds === 'all' ? { space: DiscussionSpace.COHORT } : { space: DiscussionSpace.COHORT, cohortId: { $in: cohortIds } },
      ],
    };
  }
}
