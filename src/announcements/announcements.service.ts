import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CourseAccessService } from '../access/course-access.service';
import { AuthUser } from '../auth/auth-user';
import { Cohort } from '../cohorts/cohort.schema';
import { Course } from '../courses/course.schema';
import { Enrollment } from '../enrollments/enrollment.schema';
import { NotificationsService } from '../notifications/notifications.service';
import { ProgrammeEnrollment, ProgrammeEnrollmentStatus, ProgrammeTrack } from '../programme-enrollments/programme-enrollment.schema';
import { Programme } from '../programmes/programme.schema';
import { hasAnyRole, UserRole } from '../users/roles';
import { User } from '../users/users.schema';
import { Announcement, AnnouncementDocument, AnnouncementScope } from './announcement.schema';
import { CreateAnnouncementDto, ListAnnouncementsQueryDto, UpdateAnnouncementDto } from './announcements.dto';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(id);
const STAFF_ROLES = [UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR];
const CURRENT = [ProgrammeEnrollmentStatus.ACTIVE, ProgrammeEnrollmentStatus.PAYMENT_OVERDUE];
const VISIBLE_TO = [...CURRENT, ProgrammeEnrollmentStatus.COMPLETED];

interface Target {
  scope: AnnouncementScope;
  courseId: Types.ObjectId | null;
  cohortId: Types.ObjectId | null;
  programmeId: Types.ObjectId | null;
  audienceLabel: string;
}

/** Turns Markdown into short plain paragraphs for email */
function emailParagraphs(markdown: string): string[] {
  return markdown
    .replace(/```[\s\S]*?```/g, '(code sample, see the announcement)')
    .split(/\n\s*\n/)
    .map((block) =>
      block
        .replace(/^#{1,6}\s+/gm, '')
        .replace(/\*\*(.+?)\*\*/g, '$1')
        .replace(/\[(.+?)\]\((.+?)\)/g, '$1 ($2)')
        .replace(/^\s*[-*]\s+/gm, '- ')
        .trim(),
    )
    .filter(Boolean)
    .slice(0, 8)
    .map((paragraph) => (paragraph.length > 1200 ? `${paragraph.slice(0, 1200)}...` : paragraph));
}

@Injectable()
export class AnnouncementsService {
  constructor(
    @InjectModel(Announcement.name) private readonly announcementModel: Model<AnnouncementDocument>,
    @InjectModel(Course.name) private readonly courseModel: Model<any>,
    @InjectModel(Cohort.name) private readonly cohortModel: Model<any>,
    @InjectModel(Programme.name) private readonly programmeModel: Model<any>,
    @InjectModel(Enrollment.name) private readonly enrollmentModel: Model<any>,
    @InjectModel(ProgrammeEnrollment.name) private readonly programmeEnrollmentModel: Model<any>,
    @InjectModel(User.name) private readonly userModel: Model<any>,
    private readonly access: CourseAccessService,
    private readonly notifications: NotificationsService,
  ) {}

  // ---------------------------------------------------------------- Staff

  async create(user: AuthUser, dto: CreateAnnouncementDto) {
    const target = await this.resolveTarget(user, dto);
    const recipients = await this.recipients(target);

    const announcement = await this.announcementModel.create({
      title: dto.title.trim(),
      body: dto.body.trim(),
      ...target,
      authorId: oid(user.sub),
      pinned: dto.pinned ?? false,
      emailed: dto.sendEmail !== false,
      recipientsCount: recipients.length,
    });

    const author = await this.userModel.findById(user.sub).select('firstName lastName').lean().exec();
    const from = [author?.firstName, author?.lastName].filter(Boolean).join(' ');
    await this.notifications.notify({
      userIds: recipients,
      type: 'announcement',
      title: dto.title.trim(),
      body: `${target.audienceLabel}${from ? `, from ${from}` : ''}`,
      link: `/announcements/${announcement._id}`,
      meta: { announcementId: announcement._id.toString() },
      ...(dto.sendEmail !== false
        ? {
            email: {
              subject: `${target.audienceLabel}: ${dto.title.trim()}`,
              paragraphs: [...emailParagraphs(dto.body), ...(from ? [`From ${from}`] : [])],
              actionLabel: 'Read it on AI-BBI',
            },
          }
        : {}),
    });

    return this.withAuthor(announcement.toObject());
  }

  async listForStaff(user: AuthUser, query: ListAnnouncementsQueryDto) {
    const filter: Record<string, unknown>[] = [];
    if (query.courseId) filter.push({ courseId: oid(query.courseId) });
    if (query.cohortId) filter.push({ cohortId: oid(query.cohortId) });
    if (query.programmeId) filter.push({ programmeId: oid(query.programmeId) });
    if (query.before) filter.push({ createdAt: { $lt: new Date(query.before) } });
    if (!this.access.isAdmin(user)) filter.push(await this.staffVisibility(user));

    const limit = query.limit ?? 20;
    const items = await this.announcementModel
      .find(filter.length ? { $and: filter } : {})
      .populate('authorId', 'firstName lastName')
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean()
      .exec();
    return { items, hasMore: items.length === limit };
  }

  async update(user: AuthUser, id: string, dto: UpdateAnnouncementDto) {
    const announcement = await this.manageable(user, id);
    if (dto.title !== undefined || dto.body !== undefined) announcement.editedAt = new Date();
    if (dto.title !== undefined) announcement.title = dto.title.trim();
    if (dto.body !== undefined) announcement.body = dto.body.trim();
    if (dto.pinned !== undefined) announcement.pinned = dto.pinned;
    await announcement.save();
    return this.withAuthor(announcement.toObject());
  }

  async remove(user: AuthUser, id: string): Promise<void> {
    const announcement = await this.manageable(user, id);
    await this.announcementModel.deleteOne({ _id: announcement._id }).exec();
  }

  // ---------------------------------------------------------------- Learners

  async listMine(userId: string, roles: readonly string[] | undefined, query: ListAnnouncementsQueryDto) {
    const conditions: Record<string, unknown>[] = [await this.learnerVisibility(userId)];
    if (query.courseId) {
      const course = await this.courseModel.findById(query.courseId).select('programmeId').lean().exec();
      if (!course) throw new NotFoundException('This course does not exist.');
      conditions.push({
        $or: [
          { scope: AnnouncementScope.COURSE, courseId: course._id },
          ...(course.programmeId ? [{ scope: { $in: [AnnouncementScope.PROGRAMME, AnnouncementScope.COHORT] }, programmeId: course.programmeId }] : []),
        ],
      });
    }
    if (query.before) conditions.push({ createdAt: { $lt: new Date(query.before) } });

    const limit = query.limit ?? 20;
    const items = await this.announcementModel
      .find({ $and: conditions })
      .select('-recipientsCount')
      .populate('authorId', 'firstName lastName')
      .sort({ pinned: -1, createdAt: -1 })
      .limit(limit)
      .lean()
      .exec();
    return { items, hasMore: items.length === limit, canPost: hasAnyRole(roles, STAFF_ROLES) };
  }

  async findOne(userId: string, roles: readonly string[] | undefined, id: string) {
    const announcement = await this.announcementModel.findById(id).populate('authorId', 'firstName lastName').lean().exec();
    if (!announcement) throw new NotFoundException('This announcement does not exist.');
    if (!hasAnyRole(roles, STAFF_ROLES)) {
      const visible = await this.announcementModel.exists({ $and: [{ _id: announcement._id }, await this.learnerVisibility(userId)] }).exec();
      if (!visible) throw new NotFoundException('This announcement does not exist.');
    }
    return announcement;
  }

  // ---------------------------------------------------------------- Helpers

  /** Checks the person may announce to this audience and names it */
  private async resolveTarget(user: AuthUser, dto: CreateAnnouncementDto): Promise<Target> {
    const admin = this.access.isAdmin(user);
    const coordinated = async () => (await this.access.coordinatedProgrammeIds(user)).map((id) => id.toString());

    switch (dto.scope) {
      case AnnouncementScope.EVERYONE:
        if (!admin) throw new ForbiddenException('Only admins can announce to everyone.');
        return { scope: dto.scope, courseId: null, cohortId: null, programmeId: null, audienceLabel: 'Everyone at AI-BBI' };

      case AnnouncementScope.PROGRAMME: {
        if (!dto.programmeId) throw new BadRequestException('Choose the programme.');
        const programme = await this.programmeModel.findById(dto.programmeId).select('title').lean().exec();
        if (!programme) throw new NotFoundException('This programme does not exist.');
        if (!admin && !(await coordinated()).includes(programme._id.toString())) {
          throw new ForbiddenException("Only this programme's coordinators can announce to it.");
        }
        return { scope: dto.scope, courseId: null, cohortId: null, programmeId: programme._id, audienceLabel: programme.title };
      }

      case AnnouncementScope.COHORT: {
        if (!dto.cohortId) throw new BadRequestException('Choose the cohort.');
        const cohort = await this.cohortModel.findById(dto.cohortId).select('name programmeId coordinators').lean().exec();
        if (!cohort) throw new NotFoundException('This cohort does not exist.');
        const isCohortCoordinator = (cohort.coordinators ?? []).some((id: Types.ObjectId) => id.toString() === user.sub);
        if (!admin && !isCohortCoordinator && !(await coordinated()).includes(cohort.programmeId.toString())) {
          throw new ForbiddenException("Only this cohort's coordinators can announce to it.");
        }
        return { scope: dto.scope, courseId: null, cohortId: cohort._id, programmeId: cohort.programmeId, audienceLabel: `${cohort.name} cohort` };
      }

      case AnnouncementScope.COURSE:
      default: {
        if (!dto.courseId) throw new BadRequestException('Choose the course.');
        await this.access.assertCourse(user, dto.courseId);
        const course = await this.courseModel.findById(dto.courseId).select('title programmeId').lean().exec();
        if (!course) throw new NotFoundException('This course does not exist.');
        return { scope: AnnouncementScope.COURSE, courseId: course._id, cohortId: null, programmeId: course.programmeId ?? null, audienceLabel: course.title };
      }
    }
  }

  /** Everyone who should receive the announcement */
  private async recipients(target: Target): Promise<Types.ObjectId[]> {
    switch (target.scope) {
      case AnnouncementScope.EVERYONE:
        return this.userModel.find({ status: { $ne: 'suspended' } }).distinct('_id').exec();
      case AnnouncementScope.PROGRAMME:
        return this.programmeEnrollmentModel.find({ programmeId: target.programmeId, status: { $in: CURRENT } }).distinct('userId').exec();
      case AnnouncementScope.COHORT:
        return this.programmeEnrollmentModel
          .find({ cohortId: target.cohortId, track: ProgrammeTrack.COHORT, status: { $in: CURRENT } })
          .distinct('userId')
          .exec();
      default: {
        const [direct, programme] = await Promise.all([
          this.enrollmentModel.find({ courseId: target.courseId }).distinct('userId').exec(),
          target.programmeId
            ? this.programmeEnrollmentModel.find({ programmeId: target.programmeId, status: { $in: CURRENT } }).distinct('userId').exec()
            : Promise.resolve([]),
        ]);
        const unique = new Map([...direct, ...programme].map((id: Types.ObjectId) => [id.toString(), id]));
        return [...unique.values()];
      }
    }
  }

  /** Announcements a learner may see */
  private async learnerVisibility(userId: string) {
    const [courseIds, programmeEnrollments] = await Promise.all([
      this.enrollmentModel.find({ userId: oid(userId) }).distinct('courseId').exec(),
      this.programmeEnrollmentModel.find({ userId: oid(userId), status: { $in: VISIBLE_TO } }).select('programmeId cohortId track').lean().exec(),
    ]);
    const programmeIds = programmeEnrollments.map((item: any) => item.programmeId);
    const cohortIds = programmeEnrollments.filter((item: any) => item.track === ProgrammeTrack.COHORT && item.cohortId).map((item: any) => item.cohortId);
    const programmeCourseIds = programmeIds.length ? await this.courseModel.find({ programmeId: { $in: programmeIds } }).distinct('_id').exec() : [];

    return {
      $or: [
        { scope: AnnouncementScope.EVERYONE },
        { scope: AnnouncementScope.COURSE, courseId: { $in: [...courseIds, ...programmeCourseIds] } },
        { scope: AnnouncementScope.PROGRAMME, programmeId: { $in: programmeIds } },
        { scope: AnnouncementScope.COHORT, cohortId: { $in: cohortIds } },
      ],
    };
  }

  /** Announcements a staff member may see and manage */
  private async staffVisibility(user: AuthUser) {
    const [courseIds, programmeIds, cohortIds] = await Promise.all([
      this.courseModel.find(await this.access.manageableCoursesFilter(user)).distinct('_id').exec(),
      this.access.coordinatedProgrammeIds(user),
      this.cohortModel.find({ coordinators: oid(user.sub) }).distinct('_id').exec(),
    ]);
    return {
      $or: [
        { authorId: oid(user.sub) },
        { scope: AnnouncementScope.COURSE, courseId: { $in: courseIds } },
        { scope: { $in: [AnnouncementScope.PROGRAMME, AnnouncementScope.COHORT] }, programmeId: { $in: programmeIds } },
        { scope: AnnouncementScope.COHORT, cohortId: { $in: cohortIds } },
      ],
    };
  }

  private async manageable(user: AuthUser, id: string): Promise<AnnouncementDocument> {
    const announcement = await this.announcementModel.findById(id).exec();
    if (!announcement) throw new NotFoundException('This announcement does not exist.');
    if (this.access.isAdmin(user) || announcement.authorId.toString() === user.sub) return announcement;
    const allowed = await this.announcementModel.exists({ $and: [{ _id: announcement._id }, await this.staffVisibility(user)] }).exec();
    if (!allowed) throw new ForbiddenException("You can't change this announcement.");
    return announcement;
  }

  private async withAuthor(announcement: any) {
    const author = await this.userModel.findById(announcement.authorId).select('firstName lastName').lean().exec();
    return { ...announcement, authorId: author ?? announcement.authorId };
  }
}
