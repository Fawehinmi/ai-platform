import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Activity, ActivitySchema } from '../activities/activity.schema';
import { ClassSessionsModule } from '../class-sessions/class-sessions.module';
import { Cohort, CohortSchema } from '../cohorts/cohort.schema';
import { Course, CourseSchema } from '../courses/course.schema';
import { Lesson, LessonSchema } from '../lessons/lesson.schema';
import { ProgrammeEnrollment, ProgrammeEnrollmentSchema } from '../programme-enrollments/programme-enrollment.schema';
import { Programme, ProgrammeSchema } from '../programmes/programme.schema';
import { User, UserSchema } from '../users/users.schema';
import { AdminDiscussionsController } from './admin-discussions.controller';
import { DiscussionReply, DiscussionReplySchema } from './discussion-reply.schema';
import { DiscussionReport, DiscussionReportSchema } from './discussion-report.schema';
import { AdminDiscussionReportsController, DiscussionReportsController } from './discussion-reports.controller';
import { DiscussionReportsService } from './discussion-reports.service';
import { DiscussionStaffService } from './discussion-staff.service';
import { DiscussionThread, DiscussionThreadSchema } from './discussion-thread.schema';
import { DiscussionsController } from './discussions.controller';
import { DiscussionsService } from './discussions.service';

@Module({
  imports: [
    ClassSessionsModule,
    MongooseModule.forFeature([
      { name: DiscussionThread.name, schema: DiscussionThreadSchema },
      { name: DiscussionReply.name, schema: DiscussionReplySchema },
      { name: DiscussionReport.name, schema: DiscussionReportSchema },
      { name: Course.name, schema: CourseSchema },
      { name: Cohort.name, schema: CohortSchema },
      { name: Programme.name, schema: ProgrammeSchema },
      { name: Lesson.name, schema: LessonSchema },
      { name: Activity.name, schema: ActivitySchema },
      { name: ProgrammeEnrollment.name, schema: ProgrammeEnrollmentSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  providers: [DiscussionsService, DiscussionReportsService, DiscussionStaffService],
  // The reports controller comes first so "reports" isn't read as a thread id
  controllers: [DiscussionReportsController, AdminDiscussionReportsController, AdminDiscussionsController, DiscussionsController],
  exports: [DiscussionsService, MongooseModule],
})
export class DiscussionsModule {}
