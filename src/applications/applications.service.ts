import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { CourseAccessService } from '../access/course-access.service';
import { AuthUser } from '../auth/auth-user';
import { CohortStatus } from '../cohorts/cohort.schema';
import { Cohort } from '../cohorts/cohort.schema';
import { MailService } from '../mailer/mail.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  ProgrammeEnrollment,
  ProgrammeEnrollmentStatus,
  ProgrammeTrack,
} from '../programme-enrollments/programme-enrollment.schema';
import { addDays, PLACE_HOLDING_STATUSES, ProgrammeEnrollmentsService } from '../programme-enrollments/programme-enrollments.service';
import { Programme } from '../programmes/programme.schema';
import { SettingsService } from '../settings/settings.service';
import { isStaff } from '../users/roles';
import { User } from '../users/users.schema';
import { Application, ApplicationDocument, ApplicationStatus, OPEN_APPLICATION_STATUSES } from './application.schema';
import {
  AdmitApplicationDto,
  ApplicationDecisionDto,
  CreateApplicationDto,
  ListApplicationsQueryDto,
  SubmitPlacementDto,
} from './applications.dto';
import { ProgrammePlacementService } from './programme-placement.service';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(id);
const OFFER_DAYS = 14;
const PEOPLE = 'firstName lastName email phone studentId';
const PROGRAMME_FIELDS = 'title slug levels duration certificateType';
const COHORT_FIELDS = 'name startDate endDate applicationDeadline mode venue meetingInfo price instalmentCount capacity status';

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function formatDate(date?: Date | string | null): string {
  if (!date) return '';
  return new Intl.DateTimeFormat('en-NG', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Lagos' }).format(new Date(date));
}

function formatNaira(amount: number): string {
  return new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 }).format(amount);
}

/** Applications close at the end of the deadline day */
function deadlinePassed(deadline?: Date | null, now = new Date()): boolean {
  return Boolean(deadline) && now > addDays(new Date(deadline as Date), 1);
}

@Injectable()
export class ApplicationsService {
  constructor(
    @InjectModel(Application.name) private readonly applicationModel: Model<ApplicationDocument>,
    @InjectModel(Programme.name) private readonly programmeModel: Model<any>,
    @InjectModel(Cohort.name) private readonly cohortModel: Model<any>,
    @InjectModel(User.name) private readonly userModel: Model<any>,
    @InjectModel(ProgrammeEnrollment.name) private readonly enrollmentModel: Model<any>,
    private readonly enrollments: ProgrammeEnrollmentsService,
    private readonly placement: ProgrammePlacementService,
    private readonly access: CourseAccessService,
    private readonly mail: MailService,
    private readonly settings: SettingsService,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
  ) {}

  // ---------------------------------------------------------------- Public

  /** How to join a published programme: the self-paced option and the cohorts open for applications. */
  async intakes(slug: string) {
    const programme = await this.programmeModel
      .findOne({ slug: slug.toLowerCase(), isPublished: true })
      .select('_id selfPacedOpen selfPacedPrice accessMonths renewalPrice')
      .lean()
      .exec();
    if (!programme) throw new NotFoundException('This programme is not available.');

    const cohorts = await this.cohortModel
      .find({ programmeId: programme._id, status: CohortStatus.OPEN })
      .select('name startDate endDate applicationDeadline mode venue price instalmentCount capacity')
      .sort({ startDate: 1 })
      .lean()
      .exec();

    const open = cohorts.filter((cohort: any) => !deadlinePassed(cohort.applicationDeadline));
    const withPlaces = await Promise.all(
      open.map(async (cohort: any) => ({
        ...cohort,
        placesLeft: cohort.capacity ? Math.max(0, cohort.capacity - (await this.enrollments.takenPlaces(cohort._id))) : null,
      })),
    );

    return {
      selfPaced: {
        open: Boolean(programme.selfPacedOpen),
        price: programme.selfPacedPrice ?? 0,
        accessMonths: programme.accessMonths ?? 12,
        renewalPrice: programme.renewalPrice ?? 0,
      },
      cohorts: withPlaces,
    };
  }

  // ---------------------------------------------------------------- Applicants

  async apply(userId: string, dto: CreateApplicationDto) {
    const cohort = await this.cohortModel.findById(dto.cohortId).lean().exec();
    if (!cohort || cohort.status !== CohortStatus.OPEN) {
      throw new BadRequestException("Applications for this cohort aren't open.");
    }
    if (deadlinePassed(cohort.applicationDeadline)) {
      throw new BadRequestException(`Applications for this cohort closed on ${formatDate(cohort.applicationDeadline)}.`);
    }
    const programme = await this.programmeModel.findOne({ _id: cohort.programmeId, isPublished: true }).select('title').lean().exec();
    if (!programme) throw new NotFoundException('This programme is not available.');

    const existing = await this.applicationModel
      .exists({ userId: oid(userId), cohortId: cohort._id, status: { $in: OPEN_APPLICATION_STATUSES } })
      .exec();
    if (existing) throw new ConflictException("You've already applied to this cohort.");

    const hasPlace = await this.enrollmentModel
      .exists({ userId: oid(userId), programmeId: cohort.programmeId, track: ProgrammeTrack.COHORT, status: { $in: PLACE_HOLDING_STATUSES } })
      .exec();
    if (hasPlace) throw new ConflictException('You already have a place in a cohort of this programme.');

    const needsTest = await this.placement.hasTest(cohort.programmeId);
    const application = await this.applicationModel.create({
      userId: oid(userId),
      programmeId: cohort.programmeId,
      cohortId: cohort._id,
      answers: dto.answers,
      status: needsTest ? ApplicationStatus.PLACEMENT : ApplicationStatus.UNDER_REVIEW,
      placement: needsTest
        ? null
        : { skipped: false, verdicts: [], recommendedLevelId: await this.firstLevelObjectId(cohort.programmeId) },
      submittedAt: new Date(),
    });

    await this.notify(application, `We received your application for ${programme.title}`, [
      `Thank you for applying to the ${cohort.name} cohort of ${programme.title}, starting ${formatDate(cohort.startDate)}.`,
      needsTest
        ? 'Next, take the short placement test. It shows where in the programme you should start, so you don\'t repeat what you already know.'
        : "We'll review your application and email you with a decision.",
    ], { label: needsTest ? 'Take the placement test' : 'View your application', path: `/applications/${application._id}` });

    return this.applicantView(application._id);
  }

  async mine(userId: string) {
    await this.expireOffers();
    const applications = await this.applicationModel
      .find({ userId: oid(userId) })
      .select('-staffNote')
      .populate('programmeId', 'title slug')
      .populate('cohortId', 'name startDate mode price instalmentCount')
      .sort({ submittedAt: -1 })
      .lean()
      .exec();
    return applications;
  }

  async findMine(userId: string, id: string) {
    await this.expireOffers();
    await this.ownApplication(userId, id);
    return this.applicantView(id);
  }

  async placementTest(userId: string, id: string) {
    const application = await this.ownApplication(userId, id);
    if (application.status !== ApplicationStatus.PLACEMENT) {
      throw new BadRequestException("You've already finished the placement step.");
    }
    return this.placement.buildTest(application.programmeId);
  }

  async submitPlacement(userId: string, id: string, dto: SubmitPlacementDto) {
    const application = await this.ownApplication(userId, id);
    if (application.status !== ApplicationStatus.PLACEMENT) {
      throw new BadRequestException("You've already finished the placement step.");
    }
    const result = await this.placement.evaluate(userId, application.programmeId, dto);
    application.placement = { takenAt: new Date(), skipped: false, verdicts: result.verdicts, recommendedLevelId: result.recommendedLevelId };
    application.status = ApplicationStatus.UNDER_REVIEW;
    await application.save();
    return this.applicantView(application._id);
  }

  async skipPlacement(userId: string, id: string) {
    const application = await this.ownApplication(userId, id);
    if (application.status !== ApplicationStatus.PLACEMENT) {
      throw new BadRequestException("You've already finished the placement step.");
    }
    application.placement = {
      takenAt: new Date(),
      skipped: true,
      verdicts: [],
      recommendedLevelId: await this.firstLevelObjectId(application.programmeId),
    };
    application.status = ApplicationStatus.UNDER_REVIEW;
    await application.save();
    return this.applicantView(application._id);
  }

  async withdraw(userId: string, id: string) {
    const application = await this.ownApplication(userId, id);
    const withdrawable = [ApplicationStatus.PLACEMENT, ApplicationStatus.UNDER_REVIEW, ApplicationStatus.WAITLISTED, ApplicationStatus.ADMITTED];
    if (!withdrawable.includes(application.status)) {
      throw new BadRequestException("This application can't be withdrawn.");
    }
    await this.releaseUnpaidPlace(application.programmeEnrollmentId);
    application.status = ApplicationStatus.WITHDRAWN;
    application.withdrawnAt = new Date();
    await application.save();
    return this.applicantView(application._id);
  }

  /** Everything the admission letter shows */
  async letter(userId: string, id: string) {
    const application = await this.ownApplication(userId, id);
    if (application.status !== ApplicationStatus.ADMITTED && application.status !== ApplicationStatus.ENROLLED) {
      throw new BadRequestException('There is no admission letter for this application yet.');
    }
    const [view, user, institute] = await Promise.all([
      this.applicantView(application._id),
      this.userModel.findById(userId).select('firstName lastName email studentId').lean().exec(),
      this.settings.getPublic(),
    ]);
    return {
      applicant: {
        name: [user?.firstName, user?.lastName].filter(Boolean).join(' ') || user?.email,
        email: user?.email,
        studentId: user?.studentId ?? null,
      },
      application: view,
      institute,
      issuedAt: application.decidedAt ?? application.updatedAt,
    };
  }

  // ---------------------------------------------------------------- Staff

  async list(user: AuthUser, query: ListApplicationsQueryDto) {
    await this.expireOffers();
    const page = query.page ?? 1;
    const limit = query.limit ?? 25;

    const scope = await this.staffScope(user);
    const filter: Record<string, unknown> = {};
    if (query.programmeId) filter.programmeId = oid(query.programmeId);
    if (query.cohortId) filter.cohortId = oid(query.cohortId);
    if (query.search?.trim()) {
      const pattern = new RegExp(escapeRegex(query.search.trim()), 'i');
      const people = await this.userModel
        .find({ $or: [{ email: pattern }, { firstName: pattern }, { lastName: pattern }] })
        .select('_id')
        .limit(500)
        .lean()
        .exec();
      filter.userId = { $in: people.map((person: any) => person._id) };
    }

    const listFilter = { $and: [scope, filter, query.status ? { status: query.status } : {}] };
    const [items, total, counts] = await Promise.all([
      this.applicationModel
        .find(listFilter as any)
        .populate('userId', PEOPLE)
        .populate('programmeId', 'title levels')
        .populate('cohortId', 'name startDate')
        .sort({ submittedAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean()
        .exec(),
      this.applicationModel.countDocuments(listFilter as any).exec(),
      this.applicationModel.aggregate<{ _id: string; count: number }>([
        { $match: { $and: [scope, filter] } as any },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ]),
    ]);

    return {
      items: items.map((item: any) => ({
        ...item,
        recommendedLevelName: this.levelName(item.programmeId?.levels, item.placement?.recommendedLevelId),
        startLevelName: this.levelName(item.programmeId?.levels, item.startLevelId),
      })),
      total,
      page,
      limit,
      statusCounts: Object.fromEntries(counts.map((entry) => [entry._id, entry.count])),
    };
  }

  async detail(user: AuthUser, id: string) {
    await this.expireOffers();
    const application = await this.applicationModel.findById(id).lean().exec();
    if (!application) throw new NotFoundException('This application does not exist.');
    await this.assertCanManage(user, application);

    const full: any = await this.applicationModel
      .findById(id)
      .populate('userId', PEOPLE)
      .populate('programmeId', PROGRAMME_FIELDS)
      .populate('cohortId', COHORT_FIELDS)
      .populate('decidedBy', 'firstName lastName email')
      .lean()
      .exec();
    const enrollment = full.programmeEnrollmentId ? await this.enrollmentModel.findById(full.programmeEnrollmentId).lean().exec() : null;
    const placesTaken = await this.enrollments.takenPlaces(full.cohortId._id);

    return {
      ...full,
      levels: [...(full.programmeId?.levels ?? [])].sort((a: any, b: any) => a.order - b.order),
      recommendedLevelName: this.levelName(full.programmeId?.levels, full.placement?.recommendedLevelId),
      startLevelName: this.levelName(full.programmeId?.levels, full.startLevelId),
      placesTaken,
      enrollment: enrollment ? { ...enrollment, status: this.enrollments.effectiveStatus(enrollment) } : null,
    };
  }

  /** Offers a place. The place is held for 14 days for payment; free cohorts admit straight away. */
  async admit(user: AuthUser, id: string, dto: AdmitApplicationDto) {
    const application = await this.applicationModel.findById(id).exec();
    if (!application) throw new NotFoundException('This application does not exist.');
    await this.assertCanManage(user, application);

    const admittable = [ApplicationStatus.PLACEMENT, ApplicationStatus.UNDER_REVIEW, ApplicationStatus.WAITLISTED, ApplicationStatus.OFFER_EXPIRED];
    if (!admittable.includes(application.status)) {
      throw new BadRequestException(`This application is ${application.status.replace('_', ' ')} and can't be admitted.`);
    }

    const applicant = await this.userModel.findById(application.userId).select('roles').lean().exec();
    if (isStaff(applicant?.roles)) {
      throw new BadRequestException("This person is now staff, and staff can't be admitted as learners.");
    }

    const cohort = await this.cohortModel.findById(application.cohortId).lean().exec();
    if (!cohort) throw new NotFoundException('The cohort for this application no longer exists.');
    if (cohort.status === CohortStatus.CANCELLED || cohort.status === CohortStatus.COMPLETED) {
      throw new BadRequestException(`The ${cohort.name} cohort is ${cohort.status}.`);
    }
    if (cohort.capacity && (await this.enrollments.takenPlaces(cohort._id)) >= cohort.capacity) {
      throw new BadRequestException('The cohort is full. Put the applicant on the waiting list instead.');
    }

    const programme = await this.programmeModel.findById(application.programmeId).select('title levels').lean().exec();
    const levels = programme?.levels ?? [];
    const startLevelId = dto.startLevelId ?? application.placement?.recommendedLevelId?.toString() ?? levels[0]?._id?.toString() ?? null;
    if (startLevelId && !levels.some((level: any) => level._id.toString() === startLevelId)) {
      throw new BadRequestException("That level isn't part of this programme.");
    }

    const offerExpiresAt = addDays(new Date(), OFFER_DAYS);
    const enrollment = await this.enrollments.createCohortEnrollment({
      userId: application.userId,
      programmeId: application.programmeId,
      cohortId: application.cohortId,
      applicationId: application._id,
      startLevelId,
      totalPrice: cohort.price ?? 0,
      instalmentCount: cohort.instalmentCount ?? 1,
      firstDue: offerExpiresAt,
      startDate: new Date(cohort.startDate),
    });

    application.status = ApplicationStatus.ADMITTED;
    application.startLevelId = startLevelId ? oid(startLevelId) : null;
    application.offerExpiresAt = offerExpiresAt;
    application.programmeEnrollmentId = enrollment._id;
    application.decidedBy = oid(user.sub);
    application.decidedAt = new Date();
    if (dto.message !== undefined) application.messageToApplicant = dto.message.trim();
    if (dto.note !== undefined) application.staffNote = dto.note.trim();
    await application.save();

    const levelName = this.levelName(levels, startLevelId);
    const extra = dto.message?.trim() ? [dto.message.trim()] : [];

    if (!enrollment.totalPrice) {
      // Free cohort: no payment, the place is confirmed now
      await this.enrollments.activate(enrollment._id);
      await this.notify(application, `You're in: ${programme?.title}`, [
        `You have a place in the ${cohort.name} cohort of ${programme?.title}, starting ${formatDate(cohort.startDate)}.`,
        ...(levelName ? [`You'll start at ${levelName}.`] : []),
        ...extra,
      ], { label: 'Go to your dashboard', path: '/dashboard' });
    } else {
      const firstPart = enrollment.instalments[0]?.amount ?? cohort.price;
      const parts = enrollment.instalments.length;
      await this.notify(application, `You've been offered a place in ${programme?.title}`, [
        `Congratulations. You've been offered a place in the ${cohort.name} cohort, starting ${formatDate(cohort.startDate)}.`,
        ...(levelName ? [`You'll start at ${levelName}.`] : []),
        parts > 1
          ? `The fee is ${formatNaira(enrollment.totalPrice)}, paid in ${parts} parts. Pay the first part of ${formatNaira(firstPart)} by ${formatDate(offerExpiresAt)} to confirm your place.`
          : `The fee is ${formatNaira(enrollment.totalPrice)}. Pay by ${formatDate(offerExpiresAt)} to confirm your place.`,
        'If it is not paid by then, the place goes to someone on the waiting list.',
        ...extra,
      ], { label: 'Accept and pay', path: `/applications/${application._id}` });
    }

    return this.detail(user, id);
  }

  async waitlist(user: AuthUser, id: string, dto: ApplicationDecisionDto) {
    const application = await this.decide(user, id, ApplicationStatus.WAITLISTED, dto, [
      ApplicationStatus.PLACEMENT,
      ApplicationStatus.UNDER_REVIEW,
      ApplicationStatus.OFFER_EXPIRED,
    ]);
    const programme = await this.programmeModel.findById(application.programmeId).select('title').lean().exec();
    await this.notify(application, `You're on the waiting list for ${programme?.title}`, [
      "Thank you for applying. The cohort is full or we're still reviewing, so you're on the waiting list.",
      "If a place opens up, we'll email you an offer.",
      ...(dto.message?.trim() ? [dto.message.trim()] : []),
    ], { label: 'View your application', path: `/applications/${application._id}` });
    return this.detail(user, id);
  }

  async reject(user: AuthUser, id: string, dto: ApplicationDecisionDto) {
    const application = await this.decide(user, id, ApplicationStatus.REJECTED, dto, [
      ApplicationStatus.PLACEMENT,
      ApplicationStatus.UNDER_REVIEW,
      ApplicationStatus.WAITLISTED,
      ApplicationStatus.OFFER_EXPIRED,
    ]);
    const programme = await this.programmeModel.findById(application.programmeId).select('title').lean().exec();
    await this.notify(application, `About your application to ${programme?.title}`, [
      "Thank you for applying. We're not able to offer you a place in this cohort.",
      ...(dto.message?.trim() ? [dto.message.trim()] : []),
      'You can still learn this programme self-paced if it is offered, or apply to a later cohort.',
    ], { label: 'See programmes', path: '/programmes' });
    return this.detail(user, id);
  }

  async saveNote(user: AuthUser, id: string, note: string) {
    const application = await this.applicationModel.findById(id).exec();
    if (!application) throw new NotFoundException('This application does not exist.');
    await this.assertCanManage(user, application);
    application.staffNote = note.trim();
    await application.save();
    return this.detail(user, id);
  }

  // ---------------------------------------------------------------- Helpers

  /** Offers not paid in time release their place */
  async expireOffers(): Promise<void> {
    const expired = await this.applicationModel
      .find({ status: ApplicationStatus.ADMITTED, offerExpiresAt: { $lt: new Date() } })
      .select('_id programmeEnrollmentId')
      .lean()
      .exec();
    if (expired.length === 0) return;

    for (const application of expired) {
      await this.releaseUnpaidPlace(application.programmeEnrollmentId);
    }
    await this.applicationModel
      .updateMany({ _id: { $in: expired.map((item: any) => item._id) }, status: ApplicationStatus.ADMITTED }, { $set: { status: ApplicationStatus.OFFER_EXPIRED } })
      .exec();
  }

  /** Withdraws a programme enrollment that was never paid, freeing the place */
  private async releaseUnpaidPlace(enrollmentId?: Types.ObjectId | null): Promise<void> {
    if (!enrollmentId) return;
    await this.enrollmentModel
      .updateOne(
        { _id: enrollmentId, status: ProgrammeEnrollmentStatus.AWAITING_PAYMENT, amountPaid: 0 },
        { $set: { status: ProgrammeEnrollmentStatus.WITHDRAWN, withdrawnAt: new Date() } },
      )
      .exec();
  }

  private async decide(user: AuthUser, id: string, status: ApplicationStatus, dto: ApplicationDecisionDto, allowedFrom: ApplicationStatus[]) {
    const application = await this.applicationModel.findById(id).exec();
    if (!application) throw new NotFoundException('This application does not exist.');
    await this.assertCanManage(user, application);
    if (!allowedFrom.includes(application.status)) {
      throw new BadRequestException(`This application is ${application.status.replace('_', ' ')}, so that decision isn't possible.`);
    }
    application.status = status;
    application.decidedBy = oid(user.sub);
    application.decidedAt = new Date();
    if (dto.message !== undefined) application.messageToApplicant = dto.message.trim();
    if (dto.note !== undefined) application.staffNote = dto.note.trim();
    await application.save();
    return application;
  }

  private async ownApplication(userId: string, id: string): Promise<ApplicationDocument> {
    const application = await this.applicationModel.findById(id).exec();
    if (!application || application.userId.toString() !== userId) {
      throw new NotFoundException('This application does not exist.');
    }
    return application;
  }

  /** What applicants see: no staff notes */
  private async applicantView(id: string | Types.ObjectId) {
    const application: any = await this.applicationModel
      .findById(id)
      .select('-staffNote')
      .populate('programmeId', PROGRAMME_FIELDS)
      .populate('cohortId', COHORT_FIELDS)
      .lean()
      .exec();
    if (!application) throw new NotFoundException('This application does not exist.');

    const enrollment = application.programmeEnrollmentId
      ? await this.enrollmentModel.findById(application.programmeEnrollmentId).lean().exec()
      : null;
    const levels = application.programmeId?.levels ?? [];

    return {
      ...application,
      recommendedLevelName: this.levelName(levels, application.placement?.recommendedLevelId),
      startLevelName: this.levelName(levels, application.startLevelId),
      enrollment: enrollment
        ? {
            _id: enrollment._id,
            status: this.enrollments.effectiveStatus(enrollment),
            totalPrice: enrollment.totalPrice,
            amountPaid: enrollment.amountPaid,
            instalments: enrollment.instalments,
            accessExpiresAt: enrollment.accessExpiresAt ?? null,
          }
        : null,
    };
  }

  private levelName(levels: any[] | undefined, levelId?: Types.ObjectId | string | null): string | null {
    if (!levelId) return null;
    return (levels ?? []).find((level: any) => level._id.toString() === levelId.toString())?.name ?? null;
  }

  private async firstLevelObjectId(programmeId: Types.ObjectId | string): Promise<Types.ObjectId | null> {
    const first = await this.placement.firstLevelId(programmeId);
    return first ? oid(first) : null;
  }

  /** Admins see all applications; coordinators see their programmes' and cohorts' */
  private async staffScope(user: AuthUser): Promise<Record<string, unknown>> {
    if (this.access.isAdmin(user)) return {};
    const programmes = await this.access.coordinatedProgrammeIds(user);
    const cohorts = await this.cohortModel.find({ coordinators: oid(user.sub) }).select('_id').lean().exec();
    return { $or: [{ programmeId: { $in: programmes } }, { cohortId: { $in: cohorts.map((cohort: any) => cohort._id) } }] };
  }

  private async assertCanManage(user: AuthUser, application: { programmeId: Types.ObjectId; cohortId: Types.ObjectId }) {
    if (this.access.isAdmin(user)) return;
    if (await this.access.canCoordinateProgramme(user, application.programmeId)) return;
    const cohort = await this.cohortModel.findById(application.cohortId).select('coordinators').lean().exec();
    if ((cohort?.coordinators ?? []).some((id: Types.ObjectId) => id.toString() === user.sub)) return;
    throw new ForbiddenException("You don't coordinate this programme or cohort.");
  }

  /** In the bell, and always by email: admissions decisions must reach the applicant */
  private async notify(application: { userId: Types.ObjectId }, subject: string, paragraphs: string[], action?: { label: string; path: string }) {
    await this.notifications.notify({
      userIds: [application.userId],
      type: 'application_update',
      title: subject,
      body: paragraphs[0] ?? '',
      link: action?.path ?? '',
      email: { subject, paragraphs, actionLabel: action?.label, force: true },
    });
  }
}
