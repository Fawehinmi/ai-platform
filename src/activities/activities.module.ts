import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Cohort, CohortSchema } from '../cohorts/cohort.schema';
import { Course, CourseSchema } from '../courses/course.schema';
import { Enrollment, EnrollmentSchema } from '../enrollments/enrollment.schema';
import { Lesson, LessonSchema } from '../lessons/lesson.schema';
import { ProgrammeEnrollment, ProgrammeEnrollmentSchema } from '../programme-enrollments/programme-enrollment.schema';
import { Section, SectionSchema } from '../sections/section.schema';
import { User, UserSchema } from '../users/users.schema';
import { ActivityAttempt, ActivityAttemptSchema } from './activity-attempt.schema';
import { Activity, ActivitySchema } from './activity.schema';
import {
  AdminActivitiesController,
  AdminAttemptsController,
  LearnerActivitiesController,
  LearnerAttemptsController,
} from './activities.controller';
import { ActivitiesService } from './activities.service';
import { AttemptsService } from './attempts.service';
import { DeadlineReminder, DeadlineReminderSchema } from './deadline-reminder.schema';
import { DeadlineRemindersService } from './deadline-reminders.service';
import { AdminGradebookController, LearnerGradesController } from './gradebook.controller';
import { GradebookService } from './gradebook.service';
import { PeerReview, PeerReviewSchema } from './peer-review.schema';
import { AdminPeerReviewsController, LearnerPeerReviewsController } from './peer-reviews.controller';
import { PeerReviewsService } from './peer-reviews.service';
import { Submission, SubmissionSchema } from './submission.schema';
import { AdminGradingController, AdminSubmissionsController, LearnerSubmissionsController } from './submissions.controller';
import { SubmissionsService } from './submissions.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Activity.name, schema: ActivitySchema },
      { name: ActivityAttempt.name, schema: ActivityAttemptSchema },
      { name: Submission.name, schema: SubmissionSchema },
      { name: PeerReview.name, schema: PeerReviewSchema },
      { name: DeadlineReminder.name, schema: DeadlineReminderSchema },
      { name: Section.name, schema: SectionSchema },
      { name: Lesson.name, schema: LessonSchema },
      { name: Course.name, schema: CourseSchema },
      { name: Cohort.name, schema: CohortSchema },
      { name: User.name, schema: UserSchema },
      { name: Enrollment.name, schema: EnrollmentSchema },
      { name: ProgrammeEnrollment.name, schema: ProgrammeEnrollmentSchema },
    ]),
  ],
  providers: [ActivitiesService, AttemptsService, SubmissionsService, PeerReviewsService, GradebookService, DeadlineRemindersService],
  controllers: [
    AdminActivitiesController,
    AdminAttemptsController,
    LearnerActivitiesController,
    LearnerAttemptsController,
    LearnerSubmissionsController,
    AdminGradingController,
    AdminSubmissionsController,
    LearnerPeerReviewsController,
    AdminPeerReviewsController,
    AdminGradebookController,
    LearnerGradesController,
  ],
  exports: [ActivitiesService, AttemptsService, SubmissionsService, PeerReviewsService, GradebookService, MongooseModule],
})
export class ActivitiesModule {}
