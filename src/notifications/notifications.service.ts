import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { MailService } from '../mailer/mail.service';
import { STAFF_ROLES } from '../users/roles';
import { User } from '../users/users.schema';
import { NotificationPreference, NotificationPreferenceDocument } from './notification-preference.schema';
import { LEARNER_ONLY_TYPES, Notification, NotificationCategory, NotificationDocument, NOTIFICATION_TYPES, NotificationType } from './notification.schema';
import { UpdatePreferencesDto } from './notifications.dto';

const oid = (id: string | Types.ObjectId) => new Types.ObjectId(id);

/** Email defaults for people who haven't changed their preferences */
export const DEFAULT_EMAIL: Record<string, boolean> = {
  grades: true,
  deadlines: true,
  announcements: true,
  discussion: false,
  classes: true,
  admissions: true,
  payments: true,
};
const EMAIL_CATEGORIES = Object.keys(DEFAULT_EMAIL);
const EMAIL_CONCURRENCY = 5;

export interface NotifyInput {
  userIds: (string | Types.ObjectId)[];
  type: NotificationType;
  title: string;
  body?: string;
  /** A path in the app */
  link?: string;
  meta?: Record<string, unknown>;
  /** Also email people who want this kind of notification */
  email?: {
    subject?: string;
    paragraphs: string[];
    actionLabel?: string;
    /** Send even if the person turned this kind off. For things they must see. */
    force?: boolean;
  };
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectModel(Notification.name) private readonly notificationModel: Model<NotificationDocument>,
    @InjectModel(NotificationPreference.name) private readonly preferenceModel: Model<NotificationPreferenceDocument>,
    @InjectModel(User.name) private readonly userModel: Model<any>,
    private readonly mail: MailService,
    private readonly config: ConfigService,
  ) {}

  /** Adds an in-app notification for each person, and emails those who want it. Emails go out in the background. */
  async notify(input: NotifyInput): Promise<number> {
    let ids = [...new Set(input.userIds.map((id) => id.toString()))].map(oid);
    if (ids.length && LEARNER_ONLY_TYPES.includes(input.type)) {
      const staff = await this.userModel.find({ _id: { $in: ids }, roles: { $in: STAFF_ROLES } }).distinct('_id').exec();
      const staffIds = new Set(staff.map(String));
      ids = ids.filter((id) => !staffIds.has(id.toString()));
    }
    if (!ids.length) return 0;
    const category = NOTIFICATION_TYPES[input.type] ?? NotificationCategory.GENERAL;

    await this.notificationModel.insertMany(
      ids.map((userId) => ({
        userId,
        type: input.type,
        category,
        title: input.title.slice(0, 200),
        body: (input.body ?? '').slice(0, 500),
        link: input.link ?? '',
        meta: input.meta ?? null,
        readAt: null,
      })),
      { ordered: false },
    );

    if (input.email) {
      void this.sendEmails(ids, category, input).catch((error) => this.logger.error(`Notification emails failed: ${(error as Error).message}`));
    }
    return ids.length;
  }

  // ---------------------------------------------------------------- The person's own notifications

  async list(userId: string, before?: string, limit = 20) {
    const filter: Record<string, unknown> = { userId: oid(userId) };
    if (before) filter.createdAt = { $lt: new Date(before) };
    const [items, unreadCount] = await Promise.all([
      this.notificationModel.find(filter as any).sort({ createdAt: -1 }).limit(Math.min(limit, 50)).lean().exec(),
      this.unreadCount(userId),
    ]);
    return { items, unreadCount, hasMore: items.length === Math.min(limit, 50) };
  }

  unreadCount(userId: string): Promise<number> {
    return this.notificationModel.countDocuments({ userId: oid(userId), readAt: null }).exec();
  }

  async markRead(userId: string, id: string) {
    const updated = await this.notificationModel
      .findOneAndUpdate({ _id: oid(id), userId: oid(userId) }, { $set: { readAt: new Date() } }, { new: true })
      .lean()
      .exec();
    if (!updated) throw new NotFoundException('This notification does not exist.');
    return { unreadCount: await this.unreadCount(userId) };
  }

  async markAllRead(userId: string) {
    await this.notificationModel.updateMany({ userId: oid(userId), readAt: null }, { $set: { readAt: new Date() } }).exec();
    return { unreadCount: 0 };
  }

  async getPreferences(userId: string) {
    const saved = await this.preferenceModel.findOne({ userId: oid(userId) }).lean().exec();
    return { email: Object.fromEntries(EMAIL_CATEGORIES.map((key) => [key, saved?.email?.[key] ?? DEFAULT_EMAIL[key]])) };
  }

  async updatePreferences(userId: string, dto: UpdatePreferencesDto) {
    const set: Record<string, boolean> = {};
    for (const key of EMAIL_CATEGORIES) {
      const value = (dto.email as Record<string, boolean | undefined>)[key];
      if (typeof value === 'boolean') set[`email.${key}`] = value;
    }
    await this.preferenceModel.updateOne({ userId: oid(userId) }, { $set: set }, { upsert: true }).exec();
    return this.getPreferences(userId);
  }

  // ---------------------------------------------------------------- Email

  private async sendEmails(ids: Types.ObjectId[], category: NotificationCategory, input: NotifyInput) {
    const email = input.email!;
    const [people, preferences] = await Promise.all([
      this.userModel.find({ _id: { $in: ids } }).select('email firstName status').lean().exec(),
      this.preferenceModel.find({ userId: { $in: ids } }).lean().exec(),
    ]);
    const prefsByUser = new Map(preferences.map((pref: any) => [pref.userId.toString(), pref.email ?? {}]));
    const base = (this.config.get<string>('frontendUrl') ?? 'http://localhost:3000').replace(/\/$/, '');

    const recipients = people.filter((person: any) => {
      if (!person.email || person.status === 'suspended') return false;
      if (email.force || category === NotificationCategory.GENERAL) return true;
      const own = prefsByUser.get(person._id.toString()) as Record<string, boolean | undefined> | undefined;
      return own?.[category] ?? DEFAULT_EMAIL[category] ?? true;
    });

    for (let i = 0; i < recipients.length; i += EMAIL_CONCURRENCY) {
      await Promise.all(
        recipients.slice(i, i + EMAIL_CONCURRENCY).map((person: any) =>
          this.mail
            .send({
              to: person.email,
              subject: email.subject ?? input.title,
              greeting: person.firstName ? `Hello ${person.firstName},` : 'Hello,',
              paragraphs: email.paragraphs,
              ...(input.link ? { action: { label: email.actionLabel ?? 'Open AI-BBI', url: `${base}${input.link}` } } : {}),
            })
            .catch((error: Error) => this.logger.warn(`Email to ${person.email} failed: ${error.message}`)),
        ),
      );
    }
  }
}
