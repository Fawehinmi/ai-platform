import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomInt, timingSafeEqual } from 'crypto';
import { Model, Types } from 'mongoose';
import { AuthUser } from '../auth/auth-user';
import { Course } from '../courses/course.schema';
import { ProgrammeEnrollment, ProgrammeEnrollmentStatus, ProgrammeTrack } from '../programme-enrollments/programme-enrollment.schema';
import { UserRole } from '../users/roles';
import { User } from '../users/users.schema';
import { AttendanceMethod, AttendanceRecord, AttendanceRecordDocument, AttendanceStatus } from './attendance-record.schema';
import { ClassSession, ClassSessionDocument, SessionStatus } from './class-session.schema';
import { CreateSessionDto, ListSessionsQueryDto, SaveAttendanceDto, UpdateSessionDto } from './class-sessions.dto';
import { CohortAccessService } from './cohort-access.service';
import { NotificationsService } from '../notifications/notifications.service';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(id);
const MINUTE = 60 * 1000;
const LATE_AFTER_MINUTES = 15;
const MAX_WRONG_CODES = 10;

/** Learners who hold a confirmed place in a cohort */
const ROSTER_STATUSES = [
  ProgrammeEnrollmentStatus.ACTIVE,
  ProgrammeEnrollmentStatus.PAYMENT_OVERDUE,
  ProgrammeEnrollmentStatus.COMPLETED,
  ProgrammeEnrollmentStatus.EXPIRED,
];

interface RosterPerson {
  userId: string;
  name: string;
  email: string;
  studentId: string | null;
}

function displayName(person: any): string {
  return [person?.firstName, person?.lastName].filter(Boolean).join(' ').trim() || person?.email || 'Learner';
}

function sameCode(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

@Injectable()
export class ClassSessionsService {
  /** Wrong check-in codes per learner per class, kept in memory */
  private readonly wrongCodes = new Map<string, number>();

  constructor(
    @InjectModel(ClassSession.name) private readonly sessionModel: Model<ClassSessionDocument>,
    @InjectModel(AttendanceRecord.name) private readonly attendanceModel: Model<AttendanceRecordDocument>,
    @InjectModel(ProgrammeEnrollment.name) private readonly enrollmentModel: Model<any>,
    @InjectModel(Course.name) private readonly courseModel: Model<any>,
    @InjectModel(User.name) private readonly userModel: Model<any>,
    private readonly cohortAccess: CohortAccessService,
    private readonly notifications: NotificationsService,
  ) {}

  private classTime(date: Date): string {
    return new Intl.DateTimeFormat('en-NG', { weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Lagos' }).format(date);
  }

  // ---------------------------------------------------------------- Staff: classes

  async list(user: AuthUser, query: ListSessionsQueryDto) {
    const filter: Record<string, unknown> = {};
    if (query.cohortId) {
      await this.cohortAccess.assertCohort(user, query.cohortId);
      filter.cohortId = oid(query.cohortId);
    } else {
      const allowed = await this.cohortAccess.manageableCohortIds(user);
      if (allowed !== 'all') filter.cohortId = { $in: allowed };
    }
    if (query.from || query.to) {
      filter.startsAt = {
        ...(query.from ? { $gte: new Date(query.from) } : {}),
        ...(query.to ? { $lte: new Date(query.to) } : {}),
      };
    }

    const sessions = await this.sessionModel
      .find(filter as any)
      .select('-checkInCode')
      .populate('cohortId', 'name')
      .populate('courseId', 'title')
      .populate('instructors', 'firstName lastName email')
      .sort({ startsAt: 1 })
      .limit(500)
      .lean()
      .exec();

    const counts = await this.attendanceModel.aggregate<{ _id: { session: Types.ObjectId; status: string }; count: number }>([
      { $match: { sessionId: { $in: sessions.map((session: any) => session._id) } } },
      { $group: { _id: { session: '$sessionId', status: '$status' }, count: { $sum: 1 } } },
    ]);
    const bySession = new Map<string, Record<string, number>>();
    for (const row of counts) {
      const key = row._id.session.toString();
      bySession.set(key, { ...(bySession.get(key) ?? {}), [row._id.status]: row.count });
    }

    return sessions.map((session: any) => ({ ...session, attendance: bySession.get(session._id.toString()) ?? {} }));
  }

  async create(user: AuthUser, dto: CreateSessionDto) {
    const cohort = await this.cohortAccess.assertCohort(user, dto.cohortId);
    const { startsAt, endsAt } = this.checkTimes(dto.startsAt, dto.endsAt);
    const courseId = await this.checkCourse(dto.courseId, cohort.programmeId);

    const session = await this.sessionModel.create({
      cohortId: cohort._id,
      programmeId: cohort.programmeId,
      courseId,
      title: dto.title.trim(),
      description: dto.description?.trim() ?? '',
      startsAt,
      endsAt,
      mode: dto.mode ?? cohort.mode ?? 'online',
      meetingUrl: dto.meetingUrl ?? '',
      venue: dto.venue?.trim() || (cohort.mode !== 'online' ? cohort.venue ?? '' : ''),
      materialsUrl: dto.materialsUrl ?? '',
      instructors: (dto.instructorIds ?? (user.roles.includes(UserRole.INSTRUCTOR) ? [user.sub] : [])).map((id) => oid(id)),
      createdBy: oid(user.sub),
    });

    const learners = (await this.roster(cohort._id)).map((person) => person.userId);
    if (learners.length) {
      const when = this.classTime(session.startsAt);
      await this.notifications.notify({
        userIds: learners,
        type: 'class_scheduled',
        title: `New class: ${session.title}`,
        body: `${when}, ${cohort.name} cohort`,
        link: '/schedule',
        email: {
          paragraphs: [
            `A live class has been scheduled for the ${cohort.name} cohort: ${session.title}, ${when} (Lagos time).`,
            session.mode === 'physical' ? `Venue: ${session.venue || 'to be confirmed'}.` : 'Join from your Schedule page when it starts.',
          ],
          actionLabel: 'See your schedule',
        },
      });
    }
    return this.detail(user, session._id.toString());
  }

  async update(user: AuthUser, id: string, dto: UpdateSessionDto) {
    const session = await this.loadForStaff(user, id);
    const update: Record<string, unknown> = { ...dto };
    delete update.instructorIds;

    if (dto.startsAt || dto.endsAt) {
      Object.assign(update, this.checkTimes(dto.startsAt ?? session.startsAt, dto.endsAt ?? session.endsAt));
    }
    if (dto.courseId !== undefined) update.courseId = await this.checkCourse(dto.courseId, session.programmeId);
    if (dto.instructorIds) update.instructors = dto.instructorIds.map((instructorId) => oid(instructorId));
    if (dto.title) update.title = dto.title.trim();

    await this.sessionModel.updateOne({ _id: session._id }, { $set: update }, { runValidators: true }).exec();
    await this.announceChange(session);
    return this.detail(user, id);
  }

  /** Tells the cohort about cancellations, restored classes, new times or places, and recordings */
  private async announceChange(before: ClassSessionDocument) {
    const after = await this.sessionModel.findById(before._id).lean().exec();
    if (!after) return;
    const learners = (await this.roster(after.cohortId)).map((person) => person.userId);
    if (!learners.length) return;
    const when = this.classTime(after.startsAt);

    if (after.status === SessionStatus.CANCELLED && before.status !== SessionStatus.CANCELLED) {
      await this.notifications.notify({
        userIds: learners,
        type: 'class_cancelled',
        title: `Class cancelled: ${after.title}`,
        body: after.cancelReason || when,
        link: '/schedule',
        email: {
          paragraphs: [`${after.title}, planned for ${when}, has been cancelled.`, ...(after.cancelReason ? [`Reason: ${after.cancelReason}`] : [])],
          actionLabel: 'See your schedule',
        },
      });
      return;
    }
    if (after.status === SessionStatus.SCHEDULED && before.status === SessionStatus.CANCELLED) {
      await this.notifications.notify({
        userIds: learners,
        type: 'class_scheduled',
        title: `Class back on: ${after.title}`,
        body: when,
        link: '/schedule',
        email: { paragraphs: [`${after.title} is going ahead after all, ${when} (Lagos time).`], actionLabel: 'See your schedule' },
      });
      return;
    }
    if (after.status !== SessionStatus.SCHEDULED) return;

    const moved =
      new Date(after.startsAt).getTime() !== new Date(before.startsAt).getTime() || new Date(after.endsAt).getTime() !== new Date(before.endsAt).getTime();
    const placeChanged = after.meetingUrl !== before.meetingUrl || after.venue !== before.venue || after.mode !== before.mode;
    if (moved || placeChanged) {
      const changes = [moved ? `It now starts ${when} (Lagos time).` : '', placeChanged ? (after.mode === 'physical' ? `Venue: ${after.venue}.` : 'The meeting link or place has changed.') : ''].filter(Boolean);
      await this.notifications.notify({
        userIds: learners,
        type: 'class_changed',
        title: `Class updated: ${after.title}`,
        body: changes.join(' '),
        link: '/schedule',
        email: { paragraphs: [`${after.title} has changed.`, ...changes], actionLabel: 'See your schedule' },
      });
    } else if (after.recordingUrl && after.recordingUrl !== before.recordingUrl) {
      await this.notifications.notify({
        userIds: learners,
        type: 'class_changed',
        title: `Recording available: ${after.title}`,
        body: 'Watch it from your Schedule page.',
        link: '/schedule',
      });
    }
  }

  /** Only classes with no attendance can be deleted. Others can be cancelled. */
  async remove(user: AuthUser, id: string): Promise<void> {
    const session = await this.loadForStaff(user, id);
    if (await this.attendanceModel.exists({ sessionId: session._id })) {
      throw new BadRequestException('Attendance has been taken for this class. Cancel it instead, so the records are kept.');
    }
    await this.sessionModel.deleteOne({ _id: session._id }).exec();
  }

  /** The class with its register: every learner in the cohort and their attendance */
  async detail(user: AuthUser, id: string) {
    await this.loadForStaff(user, id);
    const session: any = await this.sessionModel
      .findById(id)
      .populate('cohortId', 'name startDate mode venue')
      .populate('courseId', 'title')
      .populate('instructors', 'firstName lastName email')
      .lean()
      .exec();

    const roster = await this.roster(session.cohortId._id);
    const records = await this.attendanceModel.find({ sessionId: session._id }).lean().exec();
    const byUser = new Map(records.map((record: any) => [record.userId.toString(), record]));

    const checkInOpen = Boolean(session.checkInCode && session.checkInClosesAt && new Date(session.checkInClosesAt) > new Date());
    const { checkInCode, ...rest } = session;

    return {
      ...rest,
      checkIn: { open: checkInOpen, code: checkInOpen ? checkInCode : null, closesAt: checkInOpen ? session.checkInClosesAt : null },
      register: roster.map((person) => {
        const record: any = byUser.get(person.userId);
        return {
          ...person,
          status: record?.status ?? null,
          method: record?.method ?? null,
          note: record?.note ?? '',
          checkedInAt: record?.checkedInAt ?? null,
        };
      }),
    };
  }

  /** Saves the register. Each entry replaces that learner's record for the class. */
  async saveAttendance(user: AuthUser, id: string, dto: SaveAttendanceDto) {
    const session = await this.loadForStaff(user, id);
    if (session.status === SessionStatus.CANCELLED) throw new BadRequestException("This class was cancelled, so attendance can't be taken.");

    const rosterIds = new Set((await this.roster(session.cohortId)).map((person) => person.userId));
    const outsiders = dto.records.filter((entry) => !rosterIds.has(entry.userId));
    if (outsiders.length) throw new BadRequestException("Some of these people aren't in this cohort.");

    if (dto.records.length) {
      await this.attendanceModel.bulkWrite(
        dto.records.map((entry) => ({
          updateOne: {
            filter: { sessionId: session._id, userId: oid(entry.userId) },
            update: {
              $set: {
                cohortId: session.cohortId,
                status: entry.status,
                method: AttendanceMethod.REGISTER,
                markedBy: oid(user.sub),
                note: entry.note?.trim() ?? '',
              },
            },
            upsert: true,
          },
        })) as any,
      );
    }
    return this.detail(user, id);
  }

  async openCheckIn(user: AuthUser, id: string, minutes = 15) {
    const session = await this.loadForStaff(user, id);
    if (session.status === SessionStatus.CANCELLED) throw new BadRequestException('This class was cancelled.');
    const code = String(randomInt(0, 10000)).padStart(4, '0');
    await this.sessionModel
      .updateOne({ _id: session._id }, { $set: { checkInCode: code, checkInClosesAt: new Date(Date.now() + minutes * MINUTE) } })
      .exec();
    return this.detail(user, id);
  }

  async closeCheckIn(user: AuthUser, id: string) {
    const session = await this.loadForStaff(user, id);
    await this.sessionModel.updateOne({ _id: session._id }, { $set: { checkInClosesAt: new Date() } }).exec();
    return this.detail(user, id);
  }

  /** Attendance for everyone in a cohort, lowest rate first */
  async cohortAttendance(user: AuthUser, cohortId: string) {
    const cohort = await this.cohortAccess.assertCohort(user, cohortId);
    const held = await this.heldSessions(cohort._id);
    const roster = await this.roster(cohort._id);
    const records = await this.attendanceModel.find({ sessionId: { $in: held.map((session) => session._id) } }).lean().exec();

    const learners = roster.map((person) => ({ ...person, ...this.rate(records.filter((record: any) => record.userId.toString() === person.userId), held.length) }));
    learners.sort((a, b) => (a.rate ?? 101) - (b.rate ?? 101));
    return { cohort: { _id: cohort._id, name: cohort.name }, sessionsHeld: held.length, learners };
  }

  /** Cohorts this person can schedule classes for */
  listCohorts(user: AuthUser) {
    return this.cohortAccess.listManageable(user);
  }

  // ---------------------------------------------------------------- Learners

  /** The learner's classes: by default the last two weeks and the next two months */
  async mySchedule(userId: string, query: ListSessionsQueryDto) {
    const cohortIds = await this.learnerCohortIds(userId);
    if (cohortIds.length === 0) return [];

    const from = query.from ? new Date(query.from) : new Date(Date.now() - 14 * 24 * 60 * MINUTE);
    const to = query.to ? new Date(query.to) : new Date(Date.now() + 60 * 24 * 60 * MINUTE);
    const sessions = await this.sessionModel
      .find({ cohortId: { $in: cohortIds }, startsAt: { $gte: from, $lte: to } })
      .select('-checkInCode')
      .populate('cohortId', 'name')
      .populate('courseId', 'title')
      .populate('instructors', 'firstName lastName')
      .sort({ startsAt: 1 })
      .lean()
      .exec();

    const records = await this.attendanceModel
      .find({ userId: oid(userId), sessionId: { $in: sessions.map((session: any) => session._id) } })
      .lean()
      .exec();
    const byId = new Map(records.map((record: any) => [record.sessionId.toString(), record.status]));
    const now = new Date();

    return sessions.map((session: any) => ({
      ...session,
      myAttendance: byId.get(session._id.toString()) ?? null,
      checkInOpen: Boolean(session.checkInClosesAt && new Date(session.checkInClosesAt) > now && session.status === SessionStatus.SCHEDULED),
    }));
  }

  async checkIn(userId: string, sessionId: string, code: string) {
    const session = await this.sessionModel.findById(sessionId).exec();
    if (!session || session.status === SessionStatus.CANCELLED) throw new NotFoundException('This class is not available.');

    const cohortIds = await this.learnerCohortIds(userId);
    if (!cohortIds.some((id) => id.toString() === session.cohortId.toString())) {
      throw new ForbiddenException("You're not in this class's cohort.");
    }
    if (!session.checkInCode || !session.checkInClosesAt || session.checkInClosesAt < new Date()) {
      throw new BadRequestException('Check-in is closed for this class. Ask your instructor to mark you.');
    }

    const attemptsKey = `${sessionId}:${userId}`;
    const wrong = this.wrongCodes.get(attemptsKey) ?? 0;
    if (wrong >= MAX_WRONG_CODES) throw new ForbiddenException('Too many wrong codes. Ask your instructor to mark you.');
    if (!sameCode(code, session.checkInCode)) {
      this.wrongCodes.set(attemptsKey, wrong + 1);
      throw new BadRequestException('That code is wrong. Check the code shown in class.');
    }
    this.wrongCodes.delete(attemptsKey);

    // Never overwrite what staff already marked
    const existing = await this.attendanceModel.findOne({ sessionId: session._id, userId: oid(userId) }).lean().exec();
    if (existing && existing.status !== AttendanceStatus.ABSENT) return { status: existing.status, alreadyMarked: true };

    const now = new Date();
    const status = now.getTime() > session.startsAt.getTime() + LATE_AFTER_MINUTES * MINUTE ? AttendanceStatus.LATE : AttendanceStatus.PRESENT;
    await this.attendanceModel
      .updateOne(
        { sessionId: session._id, userId: oid(userId) },
        { $set: { cohortId: session.cohortId, status, method: AttendanceMethod.CHECK_IN, checkedInAt: now } },
        { upsert: true },
      )
      .exec();
    return { status, alreadyMarked: false };
  }

  async myAttendance(userId: string) {
    const cohortIds = await this.learnerCohortIds(userId);
    const results: any[] = [];
    for (const cohortId of cohortIds) {
      const held = await this.heldSessions(cohortId);
      const records = await this.attendanceModel
        .find({ userId: oid(userId), sessionId: { $in: held.map((session) => session._id) } })
        .lean()
        .exec();
      const cohort = await this.sessionModel.db.collection('cohorts').findOne({ _id: cohortId }, { projection: { name: 1 } });
      results.push({ cohortId, cohortName: cohort?.name ?? 'Cohort', sessionsHeld: held.length, ...this.rate(records, held.length) });
    }
    return results;
  }

  // ---------------------------------------------------------------- Helpers

  private async loadForStaff(user: AuthUser, id: string): Promise<ClassSessionDocument> {
    const session = await this.sessionModel.findById(id).exec();
    if (!session) throw new NotFoundException('This class does not exist.');
    await this.cohortAccess.assertCohort(user, session.cohortId);
    return session;
  }

  private checkTimes(start: string | Date, end: string | Date) {
    const startsAt = new Date(start);
    const endsAt = new Date(end);
    if (endsAt <= startsAt) throw new BadRequestException('The class must end after it starts.');
    if (endsAt.getTime() - startsAt.getTime() > 12 * 60 * MINUTE) throw new BadRequestException('A class can last at most 12 hours.');
    return { startsAt, endsAt };
  }

  private async checkCourse(courseId: string | null | undefined, programmeId: Types.ObjectId): Promise<Types.ObjectId | null> {
    if (!courseId) return null;
    const course = await this.courseModel.findById(courseId).select('programmeId').lean().exec();
    if (!course || course.programmeId?.toString() !== programmeId.toString()) {
      throw new BadRequestException("That course isn't part of this cohort's programme.");
    }
    return course._id;
  }

  private async roster(cohortId: Types.ObjectId | string): Promise<RosterPerson[]> {
    const enrollments = await this.enrollmentModel
      .find({ cohortId: oid(cohortId), track: ProgrammeTrack.COHORT, status: { $in: ROSTER_STATUSES } })
      .select('userId')
      .lean()
      .exec();
    const people = await this.userModel
      .find({ _id: { $in: enrollments.map((enrollment: any) => enrollment.userId) } })
      .select('firstName lastName email studentId')
      .lean()
      .exec();
    return people
      .map((person: any) => ({ userId: person._id.toString(), name: displayName(person), email: person.email, studentId: person.studentId ?? null }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  private async learnerCohortIds(userId: string): Promise<Types.ObjectId[]> {
    const enrollments = await this.enrollmentModel
      .find({ userId: oid(userId), track: ProgrammeTrack.COHORT, status: { $in: ROSTER_STATUSES } })
      .select('cohortId')
      .lean()
      .exec();
    return enrollments.filter((enrollment: any) => enrollment.cohortId).map((enrollment: any) => enrollment.cohortId);
  }

  /** Classes that have started and weren't cancelled */
  private heldSessions(cohortId: Types.ObjectId | string) {
    return this.sessionModel
      .find({ cohortId: oid(cohortId), status: SessionStatus.SCHEDULED, startsAt: { $lte: new Date() } })
      .select('_id')
      .lean()
      .exec();
  }

  /** Present and late count as attended. Excused classes don't count against the learner. */
  private rate(records: any[], held: number) {
    const count = (status: AttendanceStatus) => records.filter((record) => record.status === status).length;
    const present = count(AttendanceStatus.PRESENT);
    const late = count(AttendanceStatus.LATE);
    const absent = count(AttendanceStatus.ABSENT);
    const excused = count(AttendanceStatus.EXCUSED);
    const unmarked = Math.max(0, held - records.length);
    const counted = held - excused;
    return { present, late, absent, excused, unmarked, rate: counted > 0 ? Math.round(((present + late) / counted) * 100) : null };
  }
}
