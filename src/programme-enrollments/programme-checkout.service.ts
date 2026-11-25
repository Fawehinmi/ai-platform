import { BadRequestException, ConflictException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Application, ApplicationStatus } from '../applications/application.schema';
import { AuthUser } from '../auth/auth-user';
import { Cohort } from '../cohorts/cohort.schema';
import { MailService } from '../mailer/mail.service';
import { PaymentDocument, PaymentPurpose, PaymentStatus, PaymentType } from '../payments/payment.schema';
import { PaymentsService } from '../payments/payments.service';
import { PaystackService, PaystackTransaction } from '../paystack/paystack.service';
import { Programme } from '../programmes/programme.schema';
import { User } from '../users/users.schema';
import {
  ProgrammeEnrollment,
  ProgrammeEnrollmentDocument,
  ProgrammeEnrollmentStatus,
  ProgrammeTrack,
} from './programme-enrollment.schema';
import { addDays, ProgrammeEnrollmentsService } from './programme-enrollments.service';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(id);
const RENEWAL_WINDOW_DAYS = 30;

function formatDate(date?: Date | string | null): string {
  if (!date) return '';
  return new Intl.DateTimeFormat('en-NG', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Lagos' }).format(new Date(date));
}

function formatNaira(amount: number): string {
  return new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 }).format(amount);
}

export type CheckoutResult =
  | { enrolled: true; enrollmentId: string }
  | { enrolled: false; enrollmentId: string; authorizationUrl: string; reference: string };

@Injectable()
export class ProgrammeCheckoutService {
  private readonly logger = new Logger(ProgrammeCheckoutService.name);

  constructor(
    @InjectModel(ProgrammeEnrollment.name) private readonly enrollmentModel: Model<ProgrammeEnrollment>,
    @InjectModel(Programme.name) private readonly programmeModel: Model<any>,
    @InjectModel(Cohort.name) private readonly cohortModel: Model<any>,
    @InjectModel(Application.name) private readonly applicationModel: Model<any>,
    @InjectModel(User.name) private readonly userModel: Model<any>,
    private readonly enrollments: ProgrammeEnrollmentsService,
    private readonly payments: PaymentsService,
    private readonly paystack: PaystackService,
    private readonly mail: MailService,
    private readonly config: ConfigService,
  ) {}

  // ---------------------------------------------------------------- Starting payments

  /** Self-paced: pay and start. Free programmes start straight away. */
  async startSelfPaced(user: AuthUser, programmeId: string): Promise<CheckoutResult> {
    const programme = await this.programmeModel
      .findOne({ _id: oid(programmeId), isPublished: true })
      .select('title selfPacedOpen selfPacedPrice levels')
      .lean()
      .exec();
    if (!programme) throw new NotFoundException('This programme is not available.');
    if (!programme.selfPacedOpen) {
      throw new BadRequestException("This programme isn't open for self-paced learning. Apply to a cohort instead.");
    }

    const existing = await this.enrollmentModel
      .find({
        userId: oid(user.sub),
        programmeId: programme._id,
        status: { $nin: [ProgrammeEnrollmentStatus.WITHDRAWN, ProgrammeEnrollmentStatus.UPGRADED] },
      })
      .sort({ createdAt: -1 })
      .exec();

    for (const enrollment of existing) {
      const status = this.enrollments.effectiveStatus(enrollment);
      if ([ProgrammeEnrollmentStatus.ACTIVE, ProgrammeEnrollmentStatus.PAYMENT_OVERDUE, ProgrammeEnrollmentStatus.COMPLETED].includes(status)) {
        throw new ConflictException("You're already enrolled in this programme. You'll find it on your dashboard.");
      }
      if (status === ProgrammeEnrollmentStatus.EXPIRED && enrollment.track === ProgrammeTrack.SELF_PACED) {
        throw new BadRequestException('Your access to this programme has ended. Renew it from your dashboard.');
      }
      if (enrollment.track === ProgrammeTrack.COHORT && status === ProgrammeEnrollmentStatus.AWAITING_PAYMENT) {
        throw new BadRequestException("You've been offered a cohort place in this programme. Accept it from your application instead.");
      }
    }

    // Reuse an unpaid self-paced checkout, unless the price has changed since
    let enrollment: ProgrammeEnrollmentDocument | undefined = existing.find(
      (item) => item.track === ProgrammeTrack.SELF_PACED && item.status === ProgrammeEnrollmentStatus.AWAITING_PAYMENT,
    );
    if (enrollment && enrollment.totalPrice !== (programme.selfPacedPrice ?? 0)) {
      enrollment.status = ProgrammeEnrollmentStatus.WITHDRAWN;
      enrollment.withdrawnAt = new Date();
      await enrollment.save();
      enrollment = undefined;
    }
    if (!enrollment) enrollment = await this.enrollments.createSelfPacedEnrollment(user.sub, programme);

    if (!enrollment.totalPrice) {
      const activated = await this.enrollments.activate(enrollment._id);
      await this.sendWelcome(activated, 0);
      return { enrolled: true, enrollmentId: activated._id.toString() };
    }
    return this.startPayment(user, enrollment, PaymentPurpose.INSTALMENT, 1);
  }

  /** Pays the next unpaid instalment. For a cohort offer, the first one accepts the offer. */
  async payNext(user: AuthUser, enrollmentId: string): Promise<CheckoutResult> {
    const enrollment = await this.ownEnrollment(user, enrollmentId);
    if ([ProgrammeEnrollmentStatus.WITHDRAWN, ProgrammeEnrollmentStatus.UPGRADED].includes(enrollment.status)) {
      throw new BadRequestException("This enrollment can't take payments.");
    }

    const next = [...enrollment.instalments].sort((a, b) => a.number - b.number).find((instalment) => !instalment.paidAt);
    if (!next) throw new BadRequestException('Everything is already paid.');

    if (enrollment.status === ProgrammeEnrollmentStatus.AWAITING_PAYMENT && enrollment.applicationId) {
      const application = await this.applicationModel.findById(enrollment.applicationId).select('status offerExpiresAt').lean().exec();
      const expired = application?.offerExpiresAt && new Date(application.offerExpiresAt) < new Date();
      if (!application || application.status !== ApplicationStatus.ADMITTED || expired) {
        throw new BadRequestException('This offer has expired. Contact us if you still want a place.');
      }
    }
    return this.startPayment(user, enrollment, PaymentPurpose.INSTALMENT, next.number);
  }

  /** Extends access by another period. Allowed in the last 30 days of access, or after it ends. */
  async renew(user: AuthUser, enrollmentId: string): Promise<CheckoutResult> {
    const enrollment = await this.ownEnrollment(user, enrollmentId);
    const programme = await this.programmeModel.findById(enrollment.programmeId).select('renewalPrice').lean().exec();
    if (!programme?.renewalPrice) {
      throw new BadRequestException("Renewal isn't offered for this programme. Contact us for help.");
    }

    const status = this.enrollments.effectiveStatus(enrollment);
    if (status === ProgrammeEnrollmentStatus.PAYMENT_OVERDUE) {
      throw new BadRequestException('Pay your overdue instalment first.');
    }
    if (status !== ProgrammeEnrollmentStatus.ACTIVE && status !== ProgrammeEnrollmentStatus.EXPIRED) {
      throw new BadRequestException("This enrollment can't be renewed.");
    }
    if (status === ProgrammeEnrollmentStatus.ACTIVE && enrollment.accessExpiresAt && new Date(enrollment.accessExpiresAt) > addDays(new Date(), RENEWAL_WINDOW_DAYS)) {
      throw new BadRequestException(`You can renew in the last ${RENEWAL_WINDOW_DAYS} days of your access.`);
    }
    return this.startPayment(user, enrollment, PaymentPurpose.RENEWAL);
  }

  // ---------------------------------------------------------------- Confirming payments

  /** Called when Paystack sends the learner back. */
  async verify(user: AuthUser, reference: string) {
    const payment = await this.payments.findByReference(reference);
    if (!payment || payment.type !== PaymentType.PROGRAMME || payment.userId.toString() !== user.sub) {
      throw new NotFoundException('This payment was not found.');
    }
    if (payment.status === PaymentStatus.SUCCESS) {
      await this.apply(payment);
    } else {
      await this.completeFromTransaction(await this.paystack.verify(reference));
    }
    return this.summary(user, payment.programmeEnrollmentId!.toString());
  }

  /** Checks a Paystack transaction against the pending payment, then applies it. Used by the redirect and the webhook. */
  async completeFromTransaction(transaction: PaystackTransaction): Promise<void> {
    const payment = await this.payments.findByReference(transaction.reference);
    if (!payment || payment.type !== PaymentType.PROGRAMME) {
      throw new BadRequestException('This programme payment was not found.');
    }
    const metadata = this.paystack.readMetadata(transaction.metadata);
    if (metadata.userId && metadata.userId !== payment.userId.toString()) {
      throw new ForbiddenException('This payment belongs to someone else.');
    }
    if (transaction.status !== 'success') {
      await this.payments.markFailed(transaction.reference);
      throw new BadRequestException("The payment didn't go through.");
    }
    if (transaction.currency !== 'NGN') {
      throw new BadRequestException('This payment was made in the wrong currency.');
    }
    if (transaction.amount < Math.round(payment.amount * 100)) {
      throw new BadRequestException('The amount paid is less than the amount due.');
    }

    await this.payments.markSuccessful(transaction.reference, transaction.amount / 100);
    const paid = await this.payments.findByReference(transaction.reference);
    if (paid) await this.apply(paid);
  }

  /** What the learner sees after paying */
  async summary(user: AuthUser, enrollmentId: string) {
    const enrollment = await this.ownEnrollment(user, enrollmentId);
    const programme = await this.programmeModel.findById(enrollment.programmeId).select('title slug').lean().exec();
    const next = [...enrollment.instalments].sort((a, b) => a.number - b.number).find((instalment) => !instalment.paidAt) ?? null;
    return {
      enrollmentId: enrollment._id.toString(),
      status: this.enrollments.effectiveStatus(enrollment),
      track: enrollment.track,
      programme,
      totalPrice: enrollment.totalPrice,
      amountPaid: enrollment.amountPaid,
      accessExpiresAt: enrollment.accessExpiresAt ?? null,
      nextInstalment: next,
    };
  }

  // ---------------------------------------------------------------- Helpers

  private async startPayment(
    user: AuthUser,
    enrollment: ProgrammeEnrollmentDocument,
    purpose: PaymentPurpose,
    instalmentNumber?: number,
  ): Promise<CheckoutResult> {
    const programme = await this.programmeModel.findById(enrollment.programmeId).select('title renewalPrice').lean().exec();
    const cohort = enrollment.cohortId ? await this.cohortModel.findById(enrollment.cohortId).select('name').lean().exec() : null;

    let amount: number;
    let description: string;
    if (purpose === PaymentPurpose.RENEWAL) {
      amount = programme?.renewalPrice ?? 0;
      description = `${programme?.title}, access renewal`;
    } else {
      const instalment = enrollment.instalments.find((item) => item.number === instalmentNumber);
      if (!instalment) throw new BadRequestException('This instalment does not exist.');
      amount = instalment.amount;
      const parts = enrollment.instalments.length;
      description =
        enrollment.track === ProgrammeTrack.SELF_PACED
          ? `${programme?.title}, self-paced`
          : `${programme?.title}, ${cohort?.name ?? 'cohort'} cohort${parts > 1 ? `, part ${instalmentNumber} of ${parts}` : ''}`;
    }
    if (amount <= 0) throw new BadRequestException('There is nothing to pay.');

    const frontendUrl = (this.config.get<string>('frontendUrl') ?? 'http://localhost:3000').replace(/\/$/, '');
    const checkout = await this.paystack.initialize({
      email: user.email,
      amountKobo: Math.round(amount * 100),
      callbackUrl: `${frontendUrl}/programme-payment`,
      metadata: {
        kind: 'programme',
        userId: user.sub,
        programmeEnrollmentId: enrollment._id.toString(),
        purpose,
        instalmentNumber: instalmentNumber ?? null,
      },
    });

    await this.payments.createPendingProgrammePayment({
      userId: user.sub,
      programmeId: enrollment.programmeId,
      cohortId: enrollment.cohortId ?? null,
      programmeEnrollmentId: enrollment._id,
      purpose,
      instalmentNumber,
      reference: checkout.reference,
      amount,
      description,
    });

    return { enrolled: false, enrollmentId: enrollment._id.toString(), authorizationUrl: checkout.authorizationUrl, reference: checkout.reference };
  }

  /** Applies a successful payment exactly once: activates, records the instalment, or extends access. */
  private async apply(payment: PaymentDocument): Promise<void> {
    if (payment.status !== PaymentStatus.SUCCESS || !payment.programmeEnrollmentId) return;

    const claimed = await this.payments.markApplied(payment.reference);
    if (!claimed) {
      // Already applied. Recording an instalment again is harmless and repairs an interrupted run.
      if (payment.purpose === PaymentPurpose.INSTALMENT) {
        await this.enrollments.markInstalmentPaid(payment.programmeEnrollmentId, payment.instalmentNumber ?? 1, payment._id, payment.amount);
      }
      return;
    }

    if (payment.purpose === PaymentPurpose.RENEWAL) {
      const renewed = await this.enrollments.extendAccess(payment.programmeEnrollmentId);
      await this.sendRenewed(renewed, payment.amount);
      return;
    }

    const before = await this.enrollmentModel.findById(payment.programmeEnrollmentId).select('status').lean().exec();
    const updated = await this.enrollments.markInstalmentPaid(
      payment.programmeEnrollmentId,
      payment.instalmentNumber ?? 1,
      payment._id,
      payment.amount,
    );
    if (before?.status === ProgrammeEnrollmentStatus.AWAITING_PAYMENT) await this.sendWelcome(updated, payment.amount);
    else await this.sendReceipt(updated, payment.amount);
  }

  private async ownEnrollment(user: AuthUser, enrollmentId: string): Promise<ProgrammeEnrollmentDocument> {
    const enrollment = await this.enrollmentModel.findById(enrollmentId).exec();
    if (!enrollment || enrollment.userId.toString() !== user.sub) {
      throw new NotFoundException('This programme enrollment does not exist.');
    }
    return enrollment;
  }

  // ---------------------------------------------------------------- Emails

  private nextDueLine(enrollment: ProgrammeEnrollmentDocument): string {
    const next = [...enrollment.instalments].sort((a, b) => a.number - b.number).find((instalment) => !instalment.paidAt);
    return next
      ? `Your next payment of ${formatNaira(next.amount)} is due on ${formatDate(next.dueDate)}.`
      : 'Your fees are fully paid.';
  }

  private async sendWelcome(enrollment: ProgrammeEnrollmentDocument, amountPaid: number): Promise<void> {
    const [person, programme, cohort] = await Promise.all([
      this.userModel.findById(enrollment.userId).select('email firstName studentId').lean().exec(),
      this.programmeModel.findById(enrollment.programmeId).select('title').lean().exec(),
      enrollment.cohortId ? this.cohortModel.findById(enrollment.cohortId).select('name startDate').lean().exec() : null,
    ]);
    if (!person?.email) return;

    const paragraphs = [
      amountPaid > 0 ? `We received your payment of ${formatNaira(amountPaid)}. You're now a student of ${programme?.title}.` : `You're now a student of ${programme?.title}.`,
      ...(person.studentId ? [`Your student ID is ${person.studentId}.`] : []),
      enrollment.track === ProgrammeTrack.COHORT && cohort
        ? `Your cohort, ${cohort.name}, starts on ${formatDate(cohort.startDate)}.`
        : `You can start right away. Your access runs until ${formatDate(enrollment.accessExpiresAt)}.`,
      ...(enrollment.instalments.length > 1 ? [this.nextDueLine(enrollment)] : []),
    ];
    await this.sendTo(person, `Welcome to ${programme?.title}`, paragraphs, 'Go to your dashboard');
  }

  private async sendReceipt(enrollment: ProgrammeEnrollmentDocument, amountPaid: number): Promise<void> {
    const [person, programme] = await Promise.all([
      this.userModel.findById(enrollment.userId).select('email firstName').lean().exec(),
      this.programmeModel.findById(enrollment.programmeId).select('title').lean().exec(),
    ]);
    if (!person?.email) return;
    await this.sendTo(
      person,
      `Payment received for ${programme?.title}`,
      [`We received your payment of ${formatNaira(amountPaid)} for ${programme?.title}.`, this.nextDueLine(enrollment)],
      'Go to your dashboard',
    );
  }

  private async sendRenewed(enrollment: ProgrammeEnrollmentDocument, amountPaid: number): Promise<void> {
    const [person, programme] = await Promise.all([
      this.userModel.findById(enrollment.userId).select('email firstName').lean().exec(),
      this.programmeModel.findById(enrollment.programmeId).select('title').lean().exec(),
    ]);
    if (!person?.email) return;
    await this.sendTo(
      person,
      `Your access to ${programme?.title} is renewed`,
      [`We received your payment of ${formatNaira(amountPaid)}.`, `Your access now runs until ${formatDate(enrollment.accessExpiresAt)}.`],
      'Continue learning',
    );
  }

  private async sendTo(person: { email: string; firstName?: string }, subject: string, paragraphs: string[], actionLabel: string) {
    const base = (this.config.get<string>('frontendUrl') ?? 'http://localhost:3000').replace(/\/$/, '');
    const sent = await this.mail.send({
      to: person.email,
      subject,
      greeting: person.firstName ? `Hello ${person.firstName},` : 'Hello,',
      paragraphs,
      action: { label: actionLabel, url: `${base}/dashboard` },
    });
    if (!sent) this.logger.warn(`"${subject}" was not emailed to ${person.email}.`);
  }
}
