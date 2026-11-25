import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { MailService } from '../mailer/mail.service';
import { NotificationsService } from '../notifications/notifications.service';
import { User } from '../users/users.schema';
import {
  ProgrammeEnrollment,
  ProgrammeEnrollmentDocument,
  ProgrammeEnrollmentStatus,
  ProgrammeTrack,
} from './programme-enrollment.schema';
import { addDays, OVERDUE_GRACE_DAYS } from './programme-enrollments.service';

const EVERY_SIX_HOURS = 6 * 60 * 60 * 1000;
const DUE_SOON_DAYS = 3;
const ACCESS_ENDING_DAYS = 14;

function formatDate(date: Date | string): string {
  return new Intl.DateTimeFormat('en-NG', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Lagos' }).format(new Date(date));
}

function formatNaira(amount: number): string {
  return new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 }).format(amount);
}

/**
 * Sends payment and access reminders every six hours. Each reminder is claimed in the database
 * before it is sent, so it goes out once even when several servers run this at the same time.
 * Set REMINDERS_ENABLED=false in .env to switch it off.
 */
@Injectable()
export class RemindersService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RemindersService.name);
  private firstRun?: NodeJS.Timeout;
  private interval?: NodeJS.Timeout;
  private running = false;

  constructor(
    @InjectModel(ProgrammeEnrollment.name) private readonly enrollmentModel: Model<ProgrammeEnrollmentDocument>,
    @InjectModel(User.name) private readonly userModel: Model<any>,
    private readonly mail: MailService,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit() {
    if (process.env.REMINDERS_ENABLED === 'false') {
      this.logger.log('Reminder emails are switched off (REMINDERS_ENABLED=false).');
      return;
    }
    this.firstRun = setTimeout(() => void this.run(), 60_000);
    this.interval = setInterval(() => void this.run(), EVERY_SIX_HOURS);
    this.firstRun.unref?.();
    this.interval.unref?.();
  }

  onModuleDestroy() {
    if (this.firstRun) clearTimeout(this.firstRun);
    if (this.interval) clearInterval(this.interval);
  }

  async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const instalments = await this.instalmentReminders();
      const endings = await this.accessEndingReminders();
      if (instalments + endings > 0) this.logger.log(`Sent ${instalments} payment and ${endings} access reminder(s).`);
    } catch (error) {
      this.logger.error('Reminder run failed', (error as Error)?.stack);
    } finally {
      this.running = false;
    }
  }

  /** Offers about to expire, instalments due in 3 days, and overdue instalments */
  private async instalmentReminders(): Promise<number> {
    const now = new Date();
    const soon = addDays(now, DUE_SOON_DAYS);
    const overdueSince = addDays(now, -1);
    let sent = 0;

    const enrollments = await this.enrollmentModel
      .find({
        status: {
          $in: [ProgrammeEnrollmentStatus.AWAITING_PAYMENT, ProgrammeEnrollmentStatus.ACTIVE, ProgrammeEnrollmentStatus.PAYMENT_OVERDUE],
        },
        instalments: { $elemMatch: { paidAt: null, dueDate: { $lte: soon } } },
      })
      .populate('programmeId', 'title')
      .populate('cohortId', 'name')
      .lean()
      .exec();

    for (const enrollment of enrollments as any[]) {
      // An unfinished self-paced checkout isn't chased
      if (enrollment.status === ProgrammeEnrollmentStatus.AWAITING_PAYMENT && enrollment.track === ProgrammeTrack.SELF_PACED) continue;

      const unpaid = [...enrollment.instalments].filter((item: any) => !item.paidAt).sort((a: any, b: any) => a.number - b.number);
      for (const instalment of unpaid) {
        const due = new Date(instalment.dueDate);
        const reminded = instalment.remindedAt ? new Date(instalment.remindedAt) : null;

        let kind: 'offer' | 'soon' | 'overdue' | null = null;
        if (enrollment.status === ProgrammeEnrollmentStatus.AWAITING_PAYMENT) {
          // The first instalment of an offer: remind once before the offer expires
          if (due >= now && due <= soon && !reminded) kind = 'offer';
        } else if (due < overdueSince && (!reminded || reminded <= due)) {
          kind = 'overdue';
        } else if (due >= now && due <= soon && !reminded) {
          kind = 'soon';
        }
        if (!kind) continue;

        const claimed = await this.enrollmentModel
          .updateOne(
            {
              _id: enrollment._id,
              instalments: { $elemMatch: { number: instalment.number, paidAt: null, remindedAt: instalment.remindedAt ?? null } },
            },
            { $set: { 'instalments.$.remindedAt': now } },
          )
          .exec();
        if (claimed.modifiedCount !== 1) continue;

        await this.sendInstalmentReminder(enrollment, instalment, kind);
        sent++;
        break; // one reminder per enrollment per run
      }
    }
    return sent;
  }

  /** Access ending in the next 14 days */
  private async accessEndingReminders(): Promise<number> {
    const now = new Date();
    let sent = 0;

    const enrollments = await this.enrollmentModel
      .find({
        status: ProgrammeEnrollmentStatus.ACTIVE,
        accessExpiresAt: { $gte: now, $lte: addDays(now, ACCESS_ENDING_DAYS) },
        expiryRemindedAt: null,
      })
      .populate('programmeId', 'title renewalPrice')
      .lean()
      .exec();

    for (const enrollment of enrollments as any[]) {
      const claimed = await this.enrollmentModel
        .updateOne({ _id: enrollment._id, expiryRemindedAt: null }, { $set: { expiryRemindedAt: now } })
        .exec();
      if (claimed.modifiedCount !== 1) continue;

      const programme = enrollment.programmeId;
      const renewalPrice: number = programme?.renewalPrice ?? 0;
      await this.sendTo(
        enrollment.userId,
        `Your access to ${programme?.title} ends on ${formatDate(enrollment.accessExpiresAt)}`,
        [
          `Your access to ${programme?.title} ends on ${formatDate(enrollment.accessExpiresAt)}.`,
          renewalPrice > 0
            ? `You can renew for ${formatNaira(renewalPrice)} to keep learning for another period. Your progress is kept either way.`
            : 'Your progress is kept. Contact us if you need more time.',
        ],
        renewalPrice > 0 ? { label: 'Renew access', path: '/my-programmes' } : { label: 'Continue learning', path: '/my-programmes' },
      );
      sent++;
    }
    return sent;
  }

  private async sendInstalmentReminder(enrollment: any, instalment: any, kind: 'offer' | 'soon' | 'overdue') {
    const title = enrollment.programmeId?.title ?? 'your programme';
    const parts = enrollment.instalments.length;
    const which = parts > 1 ? `Part ${instalment.number} of ${parts}` : 'Your fee';
    const due = formatDate(instalment.dueDate);

    if (kind === 'offer') {
      await this.sendTo(
        enrollment.userId,
        `Your offer for ${title} expires on ${due}`,
        [
          `Your place in the ${enrollment.cohortId?.name ?? ''} cohort is held until ${due}.`,
          `Pay ${formatNaira(instalment.amount)} by then to keep it. After that date the place goes to someone on the waiting list.`,
        ],
        { label: 'Accept and pay', path: enrollment.applicationId ? `/applications/${enrollment.applicationId}` : '/my-programmes' },
      );
    } else if (kind === 'soon') {
      await this.sendTo(
        enrollment.userId,
        `Payment due on ${due} for ${title}`,
        [`${which}, ${formatNaira(instalment.amount)}, is due on ${due}.`],
        { label: 'Pay now', path: '/my-programmes' },
      );
    } else {
      const pauseDate = formatDate(addDays(new Date(instalment.dueDate), OVERDUE_GRACE_DAYS));
      await this.sendTo(
        enrollment.userId,
        `Your payment for ${title} is overdue`,
        [
          `${which}, ${formatNaira(instalment.amount)}, was due on ${due}.`,
          `If it isn't paid by ${pauseDate}, your programme courses pause until it is. Your progress is kept.`,
        ],
        { label: 'Pay now', path: '/my-programmes' },
      );
    }
  }

  /** In the bell, and always by email: payment deadlines must reach the learner */
  private async sendTo(userId: Types.ObjectId, subject: string, paragraphs: string[], action: { label: string; path: string }) {
    await this.notifications.notify({
      userIds: [userId],
      type: 'payment_due',
      title: subject,
      body: paragraphs[0] ?? '',
      link: action.path,
      email: { subject, paragraphs, actionLabel: action.label, force: true },
    });
  }
}
