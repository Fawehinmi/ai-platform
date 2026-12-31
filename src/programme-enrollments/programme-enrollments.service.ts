import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Application, ApplicationStatus } from '../applications/application.schema';
import { Cohort } from '../cohorts/cohort.schema';
import { Programme } from '../programmes/programme.schema';
import { UserManagementService } from '../users/user-management.service';
import {
  Instalment,
  ProgrammeEnrollment,
  ProgrammeEnrollmentDocument,
  ProgrammeEnrollmentStatus,
  ProgrammeTrack,
} from './programme-enrollment.schema';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(id);

/** Days after a missed instalment before course access pauses */
export const OVERDUE_GRACE_DAYS = 14;

/** Statuses that take up a place in a cohort */
export const PLACE_HOLDING_STATUSES = [
  ProgrammeEnrollmentStatus.AWAITING_PAYMENT,
  ProgrammeEnrollmentStatus.ACTIVE,
  ProgrammeEnrollmentStatus.PAYMENT_OVERDUE,
  ProgrammeEnrollmentStatus.COMPLETED,
];

export function addMonths(date: Date, months: number): Date {
  const result = new Date(date);
  const day = result.getDate();
  result.setMonth(result.getMonth() + months);
  if (result.getDate() < day) result.setDate(0); // e.g. 31 January + 1 month = 28 or 29 February
  return result;
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

interface StatusSource {
  status: ProgrammeEnrollmentStatus;
  accessExpiresAt?: Date | null;
  instalments?: { dueDate: Date; paidAt?: Date | null }[];
}

@Injectable()
export class ProgrammeEnrollmentsService {
  constructor(
    @InjectModel(ProgrammeEnrollment.name) private readonly enrollmentModel: Model<ProgrammeEnrollmentDocument>,
    @InjectModel(Programme.name) private readonly programmeModel: Model<any>,
    @InjectModel(Cohort.name) private readonly cohortModel: Model<any>,
    @InjectModel(Application.name) private readonly applicationModel: Model<any>,
    private readonly userManagement: UserManagementService,
  ) {}

  /**
   * Splits a price into equal parts in whole naira. The first part is due by `firstDue`,
   * the rest monthly from `startDate` (part 2 one month after the start, part 3 two months after).
   */
  buildInstalments(total: number, count: number, firstDue: Date, startDate?: Date): Instalment[] {
    if (total <= 0) return [];
    const parts = Math.max(1, Math.min(3, Math.floor(count)));
    const base = Math.floor(total / parts);
    const instalments: Instalment[] = [];
    for (let number = 1; number <= parts; number++) {
      const amount = number === parts ? total - base * (parts - 1) : base;
      const dueDate = number === 1 ? firstDue : addMonths(startDate ?? firstDue, number - 1);
      instalments.push({ number, amount, dueDate } as Instalment);
    }
    return instalments;
  }

  /** How many places in a cohort are taken or held by unpaid offers */
  takenPlaces(cohortId: string | Types.ObjectId): Promise<number> {
    return this.enrollmentModel.countDocuments({ cohortId: oid(cohortId), status: { $in: PLACE_HOLDING_STATUSES } }).exec();
  }

  /**
   * Created when an applicant is admitted. Waits for payment.
   * If the learner already paid for the self-paced programme, that amount comes off the cohort price.
   */
  async createCohortEnrollment(input: {
    userId: string | Types.ObjectId;
    programmeId: string | Types.ObjectId;
    cohortId: string | Types.ObjectId;
    applicationId: string | Types.ObjectId;
    startLevelId?: string | Types.ObjectId | null;
    totalPrice: number;
    instalmentCount: number;
    firstDue: Date;
    startDate: Date;
  }): Promise<ProgrammeEnrollmentDocument> {
    const credit = await this.selfPacedCredit(input.userId, input.programmeId);
    const totalPrice = Math.max(0, input.totalPrice - (credit?.amount ?? 0));
    const startLevelId = input.startLevelId ? oid(input.startLevelId) : null;

    return this.enrollmentModel.create({
      userId: oid(input.userId),
      programmeId: oid(input.programmeId),
      track: ProgrammeTrack.COHORT,
      cohortId: oid(input.cohortId),
      applicationId: oid(input.applicationId),
      status: ProgrammeEnrollmentStatus.AWAITING_PAYMENT,
      startLevelId,
      currentLevelId: startLevelId,
      totalPrice,
      amountPaid: 0,
      instalments: this.buildInstalments(totalPrice, input.instalmentCount, input.firstDue, input.startDate),
      upgradedFromId: credit?.id ?? null,
    });
  }

  /** Created when a learner starts the self-paced programme. Waits for payment unless it's free. */
  createSelfPacedEnrollment(
    userId: string | Types.ObjectId,
    programme: { _id: Types.ObjectId; selfPacedPrice?: number; levels?: { _id: Types.ObjectId; order: number }[] },
  ): Promise<ProgrammeEnrollmentDocument> {
    const price = programme.selfPacedPrice ?? 0;
    const firstLevel = [...(programme.levels ?? [])].sort((a, b) => a.order - b.order)[0]?._id ?? null;
    return this.enrollmentModel.create({
      userId: oid(userId),
      programmeId: programme._id,
      track: ProgrammeTrack.SELF_PACED,
      status: ProgrammeEnrollmentStatus.AWAITING_PAYMENT,
      startLevelId: firstLevel,
      currentLevelId: firstLevel,
      totalPrice: price,
      amountPaid: 0,
      instalments: this.buildInstalments(price, 1, new Date()),
    });
  }

  /**
   * The status right now. An active enrollment may have run out of time,
   * or have an instalment more than 14 days late.
   */
  effectiveStatus(enrollment: StatusSource, now = new Date()): ProgrammeEnrollmentStatus {
    if (enrollment.status !== ProgrammeEnrollmentStatus.ACTIVE && enrollment.status !== ProgrammeEnrollmentStatus.PAYMENT_OVERDUE) {
      return enrollment.status;
    }
    if (enrollment.accessExpiresAt && new Date(enrollment.accessExpiresAt) < now) return ProgrammeEnrollmentStatus.EXPIRED;
    const graceLimit = addDays(now, -OVERDUE_GRACE_DAYS);
    const overdue = (enrollment.instalments ?? []).some((instalment) => !instalment.paidAt && new Date(instalment.dueDate) < graceLimit);
    return overdue ? ProgrammeEnrollmentStatus.PAYMENT_OVERDUE : ProgrammeEnrollmentStatus.ACTIVE;
  }

  /**
   * Whether this enrollment opens the programme's courses right now. Completing the programme
   * doesn't end access: it runs to the same end date as before.
   */
  givesCourseAccess(enrollment: StatusSource, now = new Date()): boolean {
    const status = this.effectiveStatus(enrollment, now);
    if (status === ProgrammeEnrollmentStatus.COMPLETED) {
      return !enrollment.accessExpiresAt || new Date(enrollment.accessExpiresAt) >= now;
    }
    return status === ProgrammeEnrollmentStatus.ACTIVE;
  }

  /** Records a paid instalment. The first payment activates the enrollment. Safe to call twice. */
  async markInstalmentPaid(
    enrollmentId: string | Types.ObjectId,
    instalmentNumber: number,
    paymentId: string | Types.ObjectId,
    amount: number,
  ): Promise<ProgrammeEnrollmentDocument> {
    const enrollment = await this.enrollmentModel.findById(enrollmentId).exec();
    if (!enrollment) throw new NotFoundException('This programme enrollment does not exist.');

    const instalment = enrollment.instalments.find((item) => item.number === instalmentNumber);
    if (!instalment) throw new NotFoundException('This instalment does not exist.');

    if (!instalment.paidAt) {
      instalment.paidAt = new Date();
      instalment.paymentId = oid(paymentId);
      enrollment.amountPaid = Math.round((enrollment.amountPaid + amount) * 100) / 100;
      enrollment.markModified('instalments');
      await enrollment.save();
    }

    if (enrollment.status === ProgrammeEnrollmentStatus.AWAITING_PAYMENT) {
      return this.activate(enrollment._id);
    }
    if (enrollment.status === ProgrammeEnrollmentStatus.PAYMENT_OVERDUE && this.effectiveStatus(enrollment) === ProgrammeEnrollmentStatus.ACTIVE) {
      enrollment.status = ProgrammeEnrollmentStatus.ACTIVE;
      await enrollment.save();
    }
    return enrollment;
  }

  /** Makes an enrollment active, sets when access ends, and issues a student ID. */
  async activate(enrollmentId: string | Types.ObjectId): Promise<ProgrammeEnrollmentDocument> {
    const enrollment = await this.enrollmentModel.findById(enrollmentId).exec();
    if (!enrollment) throw new NotFoundException('This programme enrollment does not exist.');
    if (enrollment.status === ProgrammeEnrollmentStatus.ACTIVE) return enrollment;

    const programme = await this.programmeModel.findById(enrollment.programmeId).select('accessMonths').lean().exec();
    const accessMonths: number = programme?.accessMonths ?? 12;
    const now = new Date();

    let accessExpiresAt: Date;
    if (enrollment.track === ProgrammeTrack.COHORT && enrollment.cohortId) {
      // Cohort learners keep access for 12 months after the cohort ends
      const cohort = await this.cohortModel.findById(enrollment.cohortId).select('startDate endDate').lean().exec();
      const cohortEnd: Date = cohort?.endDate
        ? new Date(cohort.endDate)
        : addMonths(cohort?.startDate ? new Date(cohort.startDate) : now, accessMonths);
      accessExpiresAt = addMonths(cohortEnd, 12);
    } else {
      accessExpiresAt = addMonths(now, accessMonths);
    }

    enrollment.status = ProgrammeEnrollmentStatus.ACTIVE;
    enrollment.activatedAt = enrollment.activatedAt ?? now;
    enrollment.accessExpiresAt = accessExpiresAt;
    await enrollment.save();

    // An upgrade replaces the self-paced enrollment
    if (enrollment.upgradedFromId) {
      await this.enrollmentModel
        .updateOne({ _id: enrollment.upgradedFromId }, { $set: { status: ProgrammeEnrollmentStatus.UPGRADED } })
        .exec();
    }

    await this.userManagement.issueStudentId(enrollment.userId.toString());
    if (enrollment.applicationId) {
      await this.applicationModel.updateOne({ _id: enrollment.applicationId }, { $set: { status: ApplicationStatus.ENROLLED } }).exec();
    }
    return enrollment;
  }

  /** Renewal: adds another access period from today, or from the current end date if later. */
  async extendAccess(enrollmentId: string | Types.ObjectId): Promise<ProgrammeEnrollmentDocument> {
    const enrollment = await this.enrollmentModel.findById(enrollmentId).exec();
    if (!enrollment) throw new NotFoundException('This programme enrollment does not exist.');

    const programme = await this.programmeModel.findById(enrollment.programmeId).select('accessMonths').lean().exec();
    const now = new Date();
    const current = enrollment.accessExpiresAt ? new Date(enrollment.accessExpiresAt) : now;
    enrollment.accessExpiresAt = addMonths(current > now ? current : now, programme?.accessMonths ?? 12);
    if (enrollment.status === ProgrammeEnrollmentStatus.EXPIRED) enrollment.status = ProgrammeEnrollmentStatus.ACTIVE;
    enrollment.expiryRemindedAt = undefined;
    await enrollment.save();
    return enrollment;
  }

  /** A learner's programmes, newest first, with the current status worked out. */
  async findMine(userId: string) {
    const enrollments = await this.enrollmentModel
      .find({
        userId: oid(userId),
        status: { $nin: [ProgrammeEnrollmentStatus.UPGRADED, ProgrammeEnrollmentStatus.WITHDRAWN] },
      })
      .populate('programmeId', 'title slug levels coverImage renewalPrice accessMonths')
      .populate('cohortId', 'name startDate endDate mode venue meetingInfo')
      .sort({ createdAt: -1 })
      .lean()
      .exec();
    return enrollments.map((enrollment) => ({ ...enrollment, status: this.effectiveStatus(enrollment) }));
  }

  /** The learner's latest self-paced enrollment in a programme, with what they paid. */
  private async selfPacedCredit(userId: string | Types.ObjectId, programmeId: string | Types.ObjectId) {
    const previous = await this.enrollmentModel
      .findOne({
        userId: oid(userId),
        programmeId: oid(programmeId),
        track: ProgrammeTrack.SELF_PACED,
        status: { $in: [ProgrammeEnrollmentStatus.ACTIVE, ProgrammeEnrollmentStatus.PAYMENT_OVERDUE, ProgrammeEnrollmentStatus.EXPIRED] },
      })
      .sort({ createdAt: -1 })
      .lean()
      .exec();
    return previous ? { id: previous._id, amount: previous.amountPaid ?? 0 } : null;
  }
}
