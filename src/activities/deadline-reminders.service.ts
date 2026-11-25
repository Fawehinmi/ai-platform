import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Cohort } from '../cohorts/cohort.schema';
import { Course } from '../courses/course.schema';
import { MailService } from '../mailer/mail.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ProgrammeEnrollment, ProgrammeEnrollmentStatus, ProgrammeTrack } from '../programme-enrollments/programme-enrollment.schema';
import { User } from '../users/users.schema';
import { activityDates } from './activity-schedule';
import { ActivityAttempt, AttemptStatus } from './activity-attempt.schema';
import { Activity, QUESTION_KINDS } from './activity.schema';
import { DeadlineReminder } from './deadline-reminder.schema';
import { Submission } from './submission.schema';

const HOUR_MS = 60 * 60 * 1000;
const WINDOW_MS = 24 * HOUR_MS;

/** Emails cohort learners 24 hours before a due date, if they haven't handed in yet */
@Injectable()
export class DeadlineRemindersService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DeadlineRemindersService.name);
  private timer?: NodeJS.Timeout;
  private starter?: NodeJS.Timeout;
  private running = false;

  constructor(
    @InjectModel(Activity.name) private readonly activityModel: Model<any>,
    @InjectModel(ActivityAttempt.name) private readonly attemptModel: Model<any>,
    @InjectModel(Submission.name) private readonly submissionModel: Model<any>,
    @InjectModel(DeadlineReminder.name) private readonly reminderModel: Model<any>,
    @InjectModel(Course.name) private readonly courseModel: Model<any>,
    @InjectModel(Cohort.name) private readonly cohortModel: Model<any>,
    @InjectModel(ProgrammeEnrollment.name) private readonly programmeEnrollmentModel: Model<any>,
    @InjectModel(User.name) private readonly userModel: Model<any>,
    private readonly mail: MailService,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit() {
    if (process.env.DEADLINE_REMINDERS_ENABLED === 'false') return;
    this.starter = setTimeout(() => this.run(), 120_000);
    this.timer = setInterval(() => this.run(), HOUR_MS);
  }

  onModuleDestroy() {
    if (this.starter) clearTimeout(this.starter);
    if (this.timer) clearInterval(this.timer);
  }

  async run() {
    if (this.running) return;
    this.running = true;
    let sent = 0;
    try {
      const activities = await this.activityModel
        .find({ isPublished: true, dueWeek: { $ne: null } })
        .select('courseId kind title dueWeek dueDayOffset dueTime opensWeek')
        .lean()
        .exec();
      const byCourse = new Map<string, any[]>();
      for (const activity of activities) byCourse.set(activity.courseId.toString(), [...(byCourse.get(activity.courseId.toString()) ?? []), activity]);

      const now = Date.now();
      const base = (this.config.get<string>('frontendUrl') ?? 'http://localhost:3000').replace(/\/$/, '');

      for (const [courseId, list] of byCourse) {
        const course = await this.courseModel.findById(courseId).select('title programmeId').lean().exec();
        if (!course?.programmeId) continue;

        const learners = await this.programmeEnrollmentModel
          .find({
            programmeId: course.programmeId,
            track: ProgrammeTrack.COHORT,
            status: { $in: [ProgrammeEnrollmentStatus.ACTIVE, ProgrammeEnrollmentStatus.PAYMENT_OVERDUE] },
            cohortId: { $ne: null },
          })
          .select('userId cohortId')
          .lean()
          .exec();
        if (!learners.length) continue;
        const cohorts = await this.cohortModel.find({ _id: { $in: learners.map((item: any) => item.cohortId) } }).select('startDate').lean().exec();
        const startById = new Map(cohorts.map((cohort: any) => [cohort._id.toString(), new Date(cohort.startDate)]));

        for (const activity of list) {
          for (const learner of learners as any[]) {
            const { dueAt } = activityDates(activity, startById.get(learner.cohortId.toString()) ?? null);
            if (!dueAt || dueAt.getTime() <= now || dueAt.getTime() - now > WINDOW_MS) continue;

            const done = QUESTION_KINDS.includes(activity.kind)
              ? await this.attemptModel.exists({ activityId: activity._id, userId: learner.userId, status: { $ne: AttemptStatus.IN_PROGRESS } })
              : await this.submissionModel.exists({ activityId: activity._id, userId: learner.userId });
            if (done) continue;

            try {
              await this.reminderModel.create({ activityId: activity._id, userId: learner.userId, dueAt });
            } catch (error) {
              if ((error as { code?: number }).code === 11000) continue;
              throw error;
            }

            const when = new Intl.DateTimeFormat('en-NG', { weekday: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Lagos' }).format(dueAt);
            await this.notifications.notify({
              userIds: [learner.userId],
              type: 'deadline_soon',
              title: `${activity.title} is due ${when}`,
              body: `For ${course.title}. You haven't handed it in yet.`,
              link: `/activities/${activity._id}`,
              email: {
                paragraphs: [`A reminder that ${activity.title} for ${course.title} is due ${when}, Lagos time.`, "You haven't handed it in yet."],
                actionLabel: 'Open the activity',
              },
            });
            sent += 1;
          }
        }
      }
      if (sent) this.logger.log(`Sent ${sent} deadline reminder(s)`);
    } catch (error) {
      this.logger.error(`Deadline reminders failed: ${(error as Error).message}`);
    } finally {
      this.running = false;
    }
  }
}

// Keeps the import used when Types is only needed for typing elsewhere
export type _Unused = Types.ObjectId;
