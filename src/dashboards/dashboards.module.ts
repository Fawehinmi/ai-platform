import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ActivitiesModule } from '../activities/activities.module';
import { AnnouncementsModule } from '../announcements/announcements.module';
import { Application, ApplicationSchema } from '../applications/application.schema';
import { Certificate, CertificateSchema } from '../certificates/certificate.schema';
import { ClassSessionsModule } from '../class-sessions/class-sessions.module';
import { Cohort, CohortSchema } from '../cohorts/cohort.schema';
import { Course, CourseSchema } from '../courses/course.schema';
import { DiscussionsModule } from '../discussions/discussions.module';
import { Enrollment, EnrollmentSchema } from '../enrollments/enrollment.schema';
import { Lesson, LessonSchema } from '../lessons/lesson.schema';
import { ProgrammeEnrollment, ProgrammeEnrollmentSchema } from '../programme-enrollments/programme-enrollment.schema';
import { User, UserSchema } from '../users/users.schema';
import { AdminDashboardController, LearnerDashboardController } from './dashboards.controller';
import { DashboardsService } from './dashboards.service';

@Module({
  imports: [
    ActivitiesModule,
    ClassSessionsModule,
    AnnouncementsModule,
    DiscussionsModule,
    MongooseModule.forFeature([
      { name: Enrollment.name, schema: EnrollmentSchema },
      { name: Course.name, schema: CourseSchema },
      { name: Lesson.name, schema: LessonSchema },
      { name: ProgrammeEnrollment.name, schema: ProgrammeEnrollmentSchema },
      { name: Cohort.name, schema: CohortSchema },
      { name: User.name, schema: UserSchema },
      { name: Application.name, schema: ApplicationSchema },
      { name: Certificate.name, schema: CertificateSchema },
    ]),
  ],
  providers: [DashboardsService],
  controllers: [LearnerDashboardController, AdminDashboardController],
})
export class DashboardsModule {}
