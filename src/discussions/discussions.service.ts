import { BadRequestException, ForbiddenException, HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CourseAccessService } from '../access/course-access.service';
import { Activity } from '../activities/activity.schema';
import { AuthUser } from '../auth/auth-user';
import { CohortAccessService } from '../class-sessions/cohort-access.service';
import { Cohort } from '../cohorts/cohort.schema';
import { Course } from '../courses/course.schema';
import { LearnerAccessService } from '../learner-access/learner-access.service';
import { Lesson } from '../lessons/lesson.schema';
import { NotificationsService } from '../notifications/notifications.service';
import { ProgrammeEnrollment, ProgrammeEnrollmentStatus, ProgrammeTrack } from '../programme-enrollments/programme-enrollment.schema';
import { hasAnyRole, UserRole } from '../users/roles';
import { User } from '../users/users.schema';
import { DiscussionReply, DiscussionReplyDocument } from './discussion-reply.schema';
import { DiscussionStaffService } from './discussion-staff.service';
import { DiscussionSpace, DiscussionThread, DiscussionThreadDocument, ThreadKind } from './discussion-thread.schema';
import { CreateThreadDto, ListThreadsQueryDto, ModerateReplyDto, ModerateThreadDto, UpdateThreadDto } from './discussions.dto';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(id);
const PAGE_SIZE = 20;
const WINDOW_MS = 10 * 60 * 1000;
const MAX_THREADS_PER_WINDOW = 5;
const MAX_REPLIES_PER_WINDOW = 20;
const STAFF_ROLES = [UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR];
const COHORT_MEMBER = [ProgrammeEnrollmentStatus.ACTIVE, ProgrammeEnrollmentStatus.PAYMENT_OVERDUE, ProgrammeEnrollmentStatus.COMPLETED];

interface SpaceAccess {
  moderator: boolean;
  staffLabel: string | null;
  filter: Record<string, unknown>;
  courseId: Types.ObjectId | null;
  cohortId: Types.ObjectId | null;
  label: string;
}

function excerpt(markdown: string, length = 180): string {
  const plain = markdown
    .replace(/```[\s\S]*?```/g, ' [code] ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[#>*_~\[\]()]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return plain.length > length ? `${plain.slice(0, length)}...` : plain;
}

@Injectable()
export class DiscussionsService {
  constructor(
    @InjectModel(DiscussionThread.name) private readonly threadModel: Model<DiscussionThreadDocument>,
    @InjectModel(DiscussionReply.name) private readonly replyModel: Model<DiscussionReplyDocument>,
    @InjectModel(Course.name) private readonly courseModel: Model<any>,
    @InjectModel(Cohort.name) private readonly cohortModel: Model<any>,
    @InjectModel(Lesson.name) private readonly lessonModel: Model<any>,
    @InjectModel(Activity.name) private readonly activityModel: Model<any>,
    @InjectModel(ProgrammeEnrollment.name) private readonly programmeEnrollmentModel: Model<any>,
    @InjectModel(User.name) private readonly userModel: Model<any>,
    private readonly access: CourseAccessService,
    private readonly cohortAccess: CohortAccessService,
    private readonly learnerAccess: LearnerAccessService,
    private readonly notifications: NotificationsService,
    private readonly staff: DiscussionStaffService,
  ) {}

  // ---------------------------------------------------------------- Spaces

  /** The discussion spaces this person can use for a course */
  async spaces(user: AuthUser, courseId: string) {
    const course = await this.courseModel.findById(courseId).select('title programmeId').lean().exec();
    if (!course) throw new NotFoundException('This course does not exist.');
    const spaces: { space: DiscussionSpace; courseId?: string; cohortId?: string; label: string; moderator: boolean }[] = [];

    try {
      const access = await this.spaceAccess(user, DiscussionSpace.COURSE, courseId);
      spaces.push({ space: DiscussionSpace.COURSE, courseId, label: access.label, moderator: access.moderator });
    } catch {
      return spaces;
    }

    if (course.programmeId) {
      let cohorts: any[] = [];
      if (hasAnyRole(user.roles, STAFF_ROLES)) {
        const allowed = await this.cohortAccess.manageableCohortIds(user);
        cohorts = await this.cohortModel
          .find({ programmeId: course.programmeId, ...(allowed === 'all' ? {} : { _id: { $in: allowed } }) })
          .select('name')
          .sort({ startDate: -1 })
          .lean()
          .exec();
      }
      if (cohorts.length) {
        for (const cohort of cohorts) spaces.push({ space: DiscussionSpace.COHORT, cohortId: cohort._id.toString(), label: `${cohort.name} cohort`, moderator: true });
      } else {
        const mine = await this.programmeEnrollmentModel
          .find({ userId: oid(user.sub), programmeId: course.programmeId, track: ProgrammeTrack.COHORT, status: { $in: COHORT_MEMBER }, cohortId: { $ne: null } })
          .select('cohortId')
          .lean()
          .exec();
        const own = await this.cohortModel.find({ _id: { $in: mine.map((item: any) => item.cohortId) } }).select('name').lean().exec();
        for (const cohort of own) spaces.push({ space: DiscussionSpace.COHORT, cohortId: cohort._id.toString(), label: `${cohort.name} cohort`, moderator: false });
      }
    }
    return spaces;
  }

  // ---------------------------------------------------------------- Threads

  async listThreads(user: AuthUser, query: ListThreadsQueryDto) {
    const access = await this.spaceAccess(user, query.space, query.courseId, query.cohortId);
    const conditions: Record<string, unknown>[] = [access.filter];
    if (!access.moderator) conditions.push({ $or: [{ hidden: false }, { authorId: oid(user.sub) }] });
    if (query.lessonId) conditions.push({ lessonId: oid(query.lessonId) });
    if (query.activityId) conditions.push({ activityId: oid(query.activityId) });
    if (query.sort === 'unanswered') conditions.push({ kind: ThreadKind.QUESTION, acceptedReplyId: null });
    if (query.q?.trim()) conditions.push({ $text: { $search: query.q.trim() } });

    const sort: Record<string, 1 | -1> =
      query.sort === 'active' ? { pinned: -1, replyCount: -1, lastActivityAt: -1 } : { pinned: -1, lastActivityAt: -1 };
    const page = query.page ?? 1;
    const filter = { $and: conditions };

    const [threads, total] = await Promise.all([
      this.threadModel
        .find(filter as any)
        .sort(sort)
        .skip((page - 1) * PAGE_SIZE)
        .limit(PAGE_SIZE)
        .lean()
        .exec(),
      this.threadModel.countDocuments(filter as any).exec(),
    ]);
    const names = await this.names(threads.map((thread) => thread.authorId));

    return {
      space: { space: query.space, label: access.label, moderator: access.moderator },
      total,
      page,
      pageSize: PAGE_SIZE,
      items: threads.map((thread) => ({
        _id: thread._id,
        kind: thread.kind,
        title: thread.title,
        excerpt: excerpt(thread.body),
        author: this.displayName(names.get(thread.authorId.toString()), thread.staffLabel),
        staffLabel: thread.staffLabel,
        mine: thread.authorId.toString() === user.sub,
        replyCount: thread.replyCount,
        answered: Boolean(thread.acceptedReplyId),
        pinned: thread.pinned,
        locked: thread.locked,
        hidden: thread.hidden,
        lessonId: thread.lessonId,
        activityId: thread.activityId,
        lastActivityAt: thread.lastActivityAt,
        createdAt: thread.createdAt,
      })),
    };
  }

  async createThread(user: AuthUser, dto: CreateThreadDto) {
    const access = await this.spaceAccess(user, dto.space, dto.courseId, dto.cohortId);
    await this.rateLimit(this.threadModel, user.sub, MAX_THREADS_PER_WINDOW, 'You have started several threads in the last few minutes. Please wait a little before starting another.');

    if (dto.lessonId) {
      const lesson = await this.lessonModel.findById(dto.lessonId).select('courseId').lean().exec();
      if (!lesson || (access.courseId && lesson.courseId.toString() !== access.courseId.toString())) throw new BadRequestException('That lesson is not part of this course.');
    }
    if (dto.activityId) {
      const activity = await this.activityModel.findById(dto.activityId).select('courseId').lean().exec();
      if (!activity || (access.courseId && activity.courseId.toString() !== access.courseId.toString())) throw new BadRequestException('That activity is not part of this course.');
    }

    const thread = await this.threadModel.create({
      space: dto.space,
      courseId: access.courseId,
      cohortId: access.cohortId,
      lessonId: dto.lessonId ? oid(dto.lessonId) : null,
      activityId: dto.activityId ? oid(dto.activityId) : null,
      kind: dto.kind,
      title: dto.title.trim(),
      body: dto.body.trim(),
      authorId: oid(user.sub),
      staffLabel: access.staffLabel,
      lastActivityAt: new Date(),
    });

    // A learner's question goes to the staff who look after the space
    if (dto.kind === ThreadKind.QUESTION && !access.moderator) {
      const staff = (await this.staff.staffFor(thread)).filter((id) => id.toString() !== user.sub);
      if (staff.length) {
        const author = await this.userModel.findById(user.sub).select('firstName lastName').lean().exec();
        const who = this.displayName(author, null);
        await this.notifications.notify({
          userIds: staff,
          type: 'forum_new_question',
          title: `New question in ${access.label}: ${thread.title}`,
          body: excerpt(thread.body, 140),
          link: `/admin/discussions/${thread._id}`,
          email: { subject: `New question: ${thread.title}`, paragraphs: [`${who} asked in ${access.label}:`, excerpt(thread.body, 600)], actionLabel: 'Answer it' },
        });
      }
    }
    return this.getThread(user, thread._id.toString());
  }

  /** The thread with its replies. The accepted answer comes first. */
  async getThread(user: AuthUser, id: string) {
    const thread = await this.threadModel.findById(id).lean().exec();
    if (!thread) throw new NotFoundException('This thread does not exist.');
    const access = await this.threadAccess(user, thread);
    const mineThread = thread.authorId.toString() === user.sub;
    if (thread.hidden && !access.moderator && !mineThread) throw new NotFoundException('This thread does not exist.');

    const replies = await this.replyModel
      .find({ threadId: thread._id, ...(access.moderator ? {} : { $or: [{ hidden: false }, { authorId: oid(user.sub) }] }) })
      .sort({ createdAt: 1 })
      .lean()
      .exec();
    const names = await this.names([thread.authorId, ...replies.map((reply) => reply.authorId)]);
    const accepted = thread.acceptedReplyId?.toString() ?? null;
    const ordered = [...replies].sort((a, b) => Number(b._id.toString() === accepted) - Number(a._id.toString() === accepted));

    return {
      space: { space: thread.space, courseId: thread.courseId, cohortId: thread.cohortId, label: access.label, moderator: access.moderator },
      thread: {
        ...thread,
        author: this.displayName(names.get(thread.authorId.toString()), thread.staffLabel),
        mine: mineThread,
        canEdit: mineThread || access.moderator,
        canDelete: access.moderator || (mineThread && thread.replyCount === 0),
        canAccept: thread.kind === ThreadKind.QUESTION && (mineThread || access.moderator),
        canReply: !thread.locked || access.moderator,
        hiddenBy: undefined,
      },
      replies: ordered.map((reply) => ({
        _id: reply._id,
        body: reply.body,
        author: this.displayName(names.get(reply.authorId.toString()), reply.staffLabel),
        staffLabel: reply.staffLabel,
        mine: reply.authorId.toString() === user.sub,
        helpfulCount: reply.helpfulCount,
        markedHelpful: reply.helpfulBy.some((personId) => personId.toString() === user.sub),
        accepted: reply._id.toString() === accepted,
        hidden: reply.hidden,
        hiddenReason: reply.hidden && (access.moderator || reply.authorId.toString() === user.sub) ? reply.hiddenReason : '',
        editedAt: reply.editedAt,
        createdAt: reply.createdAt,
      })),
    };
  }

  async updateThread(user: AuthUser, id: string, dto: UpdateThreadDto) {
    const thread = await this.threadModel.findById(id).exec();
    if (!thread) throw new NotFoundException('This thread does not exist.');
    const access = await this.threadAccess(user, thread);
    if (thread.authorId.toString() !== user.sub && !access.moderator) throw new ForbiddenException('Only the author can edit this post.');
    if (dto.title !== undefined) thread.title = dto.title.trim();
    if (dto.body !== undefined) thread.body = dto.body.trim();
    thread.editedAt = new Date();
    await thread.save();
    return this.getThread(user, id);
  }

  async deleteThread(user: AuthUser, id: string): Promise<void> {
    const thread = await this.threadModel.findById(id).exec();
    if (!thread) throw new NotFoundException('This thread does not exist.');
    const access = await this.threadAccess(user, thread);
    const mine = thread.authorId.toString() === user.sub;
    if (!access.moderator && !(mine && thread.replyCount === 0)) {
      throw new ForbiddenException(mine ? 'Threads with replies can only be removed by staff.' : 'Only the author or staff can delete this thread.');
    }
    await Promise.all([this.replyModel.deleteMany({ threadId: thread._id }).exec(), this.threadModel.deleteOne({ _id: thread._id }).exec()]);
  }

  // ---------------------------------------------------------------- Replies

  async reply(user: AuthUser, threadId: string, body: string) {
    const thread = await this.threadModel.findById(threadId).exec();
    if (!thread) throw new NotFoundException('This thread does not exist.');
    const access = await this.threadAccess(user, thread);
    if (thread.hidden && !access.moderator) throw new ForbiddenException('This thread is hidden.');
    if (thread.locked && !access.moderator) throw new ForbiddenException('This thread is locked. Only staff can reply.');
    await this.rateLimit(this.replyModel, user.sub, MAX_REPLIES_PER_WINDOW, "You've replied a lot in the last few minutes. Please wait a little before replying again.");

    const reply = await this.replyModel.create({ threadId: thread._id, authorId: oid(user.sub), body: body.trim(), staffLabel: access.staffLabel });
    thread.replyCount += 1;
    thread.lastActivityAt = new Date();
    await thread.save();

    // Tell the author and everyone who replied before, except the person replying
    const earlier = await this.replyModel.find({ threadId: thread._id }).distinct('authorId').exec();
    const recipients = [thread.authorId, ...earlier].map((personId) => personId.toString()).filter((personId) => personId !== user.sub);
    if (recipients.length) {
      const replier = await this.userModel.findById(user.sub).select('firstName lastName').lean().exec();
      const who = this.displayName(replier, access.staffLabel);
      await this.notifications.notify({
        userIds: [...new Set(recipients)].slice(0, 100),
        type: 'forum_reply',
        title: `${who} replied: ${thread.title}`,
        body: excerpt(body, 140),
        link: `/discussions/${thread._id}#reply-${reply._id}`,
        email: { subject: `New reply: ${thread.title}`, paragraphs: [`${who} replied in ${access.label}:`, excerpt(body, 600)], actionLabel: 'Read the reply' },
      });
    }
    return this.getThread(user, threadId);
  }

  async updateReply(user: AuthUser, replyId: string, body: string) {
    const reply = await this.replyModel.findById(replyId).exec();
    if (!reply) throw new NotFoundException('This reply does not exist.');
    const thread = await this.threadModel.findById(reply.threadId).lean().exec();
    const access = await this.threadAccess(user, thread!);
    if (reply.authorId.toString() !== user.sub && !access.moderator) throw new ForbiddenException('Only the author can edit this reply.');
    reply.body = body.trim();
    reply.editedAt = new Date();
    await reply.save();
    return this.getThread(user, reply.threadId.toString());
  }

  async deleteReply(user: AuthUser, replyId: string) {
    const reply = await this.replyModel.findById(replyId).exec();
    if (!reply) throw new NotFoundException('This reply does not exist.');
    const thread = await this.threadModel.findById(reply.threadId).exec();
    const access = await this.threadAccess(user, thread!);
    if (reply.authorId.toString() !== user.sub && !access.moderator) throw new ForbiddenException('Only the author or staff can delete this reply.');
    await this.replyModel.deleteOne({ _id: reply._id }).exec();
    if (thread) {
      thread.replyCount = Math.max(0, thread.replyCount - 1);
      if (thread.acceptedReplyId?.toString() === replyId) thread.acceptedReplyId = null;
      await thread.save();
    }
    return this.getThread(user, reply.threadId.toString());
  }

  async toggleHelpful(user: AuthUser, replyId: string) {
    const reply = await this.replyModel.findById(replyId).exec();
    if (!reply) throw new NotFoundException('This reply does not exist.');
    const thread = await this.threadModel.findById(reply.threadId).lean().exec();
    await this.threadAccess(user, thread!);
    if (reply.authorId.toString() === user.sub) throw new BadRequestException("You can't mark your own reply as helpful.");

    const marked = reply.helpfulBy.some((personId) => personId.toString() === user.sub);
    await this.replyModel
      .updateOne(
        { _id: reply._id },
        marked ? { $pull: { helpfulBy: oid(user.sub) }, $inc: { helpfulCount: -1 } } : { $addToSet: { helpfulBy: oid(user.sub) }, $inc: { helpfulCount: 1 } },
      )
      .exec();
    return { markedHelpful: !marked, helpfulCount: Math.max(0, reply.helpfulCount + (marked ? -1 : 1)) };
  }

  async acceptAnswer(user: AuthUser, threadId: string, replyId: string | null | undefined) {
    const thread = await this.threadModel.findById(threadId).exec();
    if (!thread) throw new NotFoundException('This thread does not exist.');
    const access = await this.threadAccess(user, thread);
    if (thread.kind !== ThreadKind.QUESTION) throw new BadRequestException('Only questions have an accepted answer.');
    if (thread.authorId.toString() !== user.sub && !access.moderator) throw new ForbiddenException('Only the person who asked, or staff, can accept an answer.');

    if (!replyId) {
      thread.acceptedReplyId = null;
      await thread.save();
      return this.getThread(user, threadId);
    }
    const reply = await this.replyModel.findOne({ _id: oid(replyId), threadId: thread._id }).lean().exec();
    if (!reply) throw new NotFoundException('That reply is not in this thread.');
    thread.acceptedReplyId = reply._id;
    await thread.save();

    if (reply.authorId.toString() !== user.sub) {
      await this.notifications.notify({
        userIds: [reply.authorId],
        type: 'answer_accepted',
        title: `Your answer was accepted: ${thread.title}`,
        body: 'Thank you for helping.',
        link: `/discussions/${thread._id}#reply-${reply._id}`,
      });
    }
    return this.getThread(user, threadId);
  }

  // ---------------------------------------------------------------- Moderation (staff of the space)

  async moderateThread(user: AuthUser, id: string, dto: ModerateThreadDto) {
    const thread = await this.threadModel.findById(id).exec();
    if (!thread) throw new NotFoundException('This thread does not exist.');
    const access = await this.threadAccess(user, thread);
    if (!access.moderator) throw new ForbiddenException('Only staff can moderate this discussion.');

    if (dto.pinned !== undefined) thread.pinned = dto.pinned;
    if (dto.locked !== undefined) thread.locked = dto.locked;
    const newlyHidden = dto.hidden === true && !thread.hidden;
    if (dto.hidden !== undefined) {
      thread.hidden = dto.hidden;
      thread.hiddenReason = dto.hidden ? dto.reason?.trim() ?? '' : '';
      thread.hiddenBy = dto.hidden ? oid(user.sub) : null;
    }
    await thread.save();

    if (newlyHidden && thread.authorId.toString() !== user.sub) {
      await this.notifications.notify({
        userIds: [thread.authorId],
        type: 'post_moderated',
        title: `Your post was hidden: ${thread.title}`,
        body: thread.hiddenReason || 'A member of staff hid it from the discussion.',
        link: `/discussions/${thread._id}`,
      });
    }
    return this.getThread(user, id);
  }

  async moderateReply(user: AuthUser, replyId: string, dto: ModerateReplyDto) {
    const reply = await this.replyModel.findById(replyId).exec();
    if (!reply) throw new NotFoundException('This reply does not exist.');
    const thread = await this.threadModel.findById(reply.threadId).lean().exec();
    const access = await this.threadAccess(user, thread!);
    if (!access.moderator) throw new ForbiddenException('Only staff can moderate this discussion.');

    const newlyHidden = dto.hidden && !reply.hidden;
    reply.hidden = dto.hidden;
    reply.hiddenReason = dto.hidden ? dto.reason?.trim() ?? '' : '';
    reply.hiddenBy = dto.hidden ? oid(user.sub) : null;
    await reply.save();

    if (newlyHidden && reply.authorId.toString() !== user.sub) {
      await this.notifications.notify({
        userIds: [reply.authorId],
        type: 'post_moderated',
        title: `Your reply was hidden: ${thread!.title}`,
        body: reply.hiddenReason || 'A member of staff hid it from the discussion.',
        link: `/discussions/${thread!._id}#reply-${reply._id}`,
      });
    }
    return this.getThread(user, reply.threadId.toString());
  }

  // ---------------------------------------------------------------- Access

  /** Whether the person can use this space, and whether they moderate it */
  async spaceAccess(user: AuthUser, space: DiscussionSpace, courseId?: string | null, cohortId?: string | null): Promise<SpaceAccess> {
    const staff = hasAnyRole(user.roles, STAFF_ROLES);
    const label = this.staffLabelFor(user);

    if (space === DiscussionSpace.COHORT) {
      if (!cohortId) throw new BadRequestException('Choose the cohort.');
      const cohort = await this.cohortModel.findById(cohortId).select('name').lean().exec();
      if (!cohort) throw new NotFoundException('This cohort does not exist.');
      let moderator = false;
      if (staff) {
        try {
          await this.cohortAccess.assertCohort(user, cohortId);
          moderator = true;
        } catch {
          moderator = false;
        }
      }
      if (!moderator) {
        if (staff) throw new ForbiddenException("You don't teach or coordinate this cohort.");
        const member = await this.programmeEnrollmentModel
          .exists({ userId: oid(user.sub), cohortId: oid(cohortId), track: ProgrammeTrack.COHORT, status: { $in: COHORT_MEMBER } })
          .exec();
        if (!member) throw new ForbiddenException("This discussion is for the cohort's learners and staff.");
      }
      return {
        moderator,
        staffLabel: moderator ? label : null,
        filter: { space, cohortId: cohort._id },
        courseId: null,
        cohortId: cohort._id,
        label: `${cohort.name} cohort`,
      };
    }

    if (!courseId) throw new BadRequestException('Choose the course.');
    const course = await this.courseModel.findById(courseId).select('title').lean().exec();
    if (!course) throw new NotFoundException('This course does not exist.');
    let moderator = false;
    if (staff) {
      try {
        await this.access.assertCourse(user, courseId);
        moderator = true;
      } catch {
        moderator = false;
      }
    }
    if (!moderator && staff) throw new ForbiddenException("You don't teach this course.");
    if (!moderator && !(await this.learnerAccess.check(user.sub, courseId)).allowed) {
      throw new ForbiddenException('Enroll in this course to join its discussion.');
    }
    return {
      moderator,
      staffLabel: moderator ? label : null,
      filter: { space: DiscussionSpace.COURSE, courseId: course._id },
      courseId: course._id,
      cohortId: null,
      label: course.title,
    };
  }

  private threadAccess(user: AuthUser, thread: { space: DiscussionSpace; courseId?: Types.ObjectId | null; cohortId?: Types.ObjectId | null }) {
    return this.spaceAccess(user, thread.space, thread.courseId?.toString(), thread.cohortId?.toString());
  }

  private staffLabelFor(user: AuthUser): string {
    if (user.roles.includes(UserRole.SUPER_ADMIN) || user.roles.includes(UserRole.ADMIN)) return 'Staff';
    if (user.roles.includes(UserRole.COORDINATOR)) return 'Coordinator';
    return 'Instructor';
  }

  private async rateLimit(model: Model<any>, userId: string, max: number, message: string) {
    const recent = await model.countDocuments({ authorId: oid(userId), createdAt: { $gt: new Date(Date.now() - WINDOW_MS) } }).exec();
    if (recent >= max) throw new HttpException(message, HttpStatus.TOO_MANY_REQUESTS);
  }

  private async names(ids: Types.ObjectId[]) {
    const unique = [...new Set(ids.map((id) => id.toString()))].map(oid);
    const people = await this.userModel.find({ _id: { $in: unique } }).select('firstName lastName').lean().exec();
    return new Map(people.map((person: any) => [person._id.toString(), person]));
  }

  /** Staff: full name. Learners: first name and initial, for privacy. */
  private displayName(person: { firstName?: string; lastName?: string } | null | undefined, staffLabel: string | null): string {
    if (!person) return 'Former member';
    const first = person.firstName?.trim() || 'Learner';
    if (staffLabel) return [person.firstName, person.lastName].filter(Boolean).join(' ') || first;
    return person.lastName ? `${first} ${person.lastName.trim().charAt(0).toUpperCase()}.` : first;
  }
}
