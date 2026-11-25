import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Cohort, CohortSchema } from '../cohorts/cohort.schema';
import { Course, CourseSchema } from '../courses/course.schema';
import { Enrollment, EnrollmentSchema } from '../enrollments/enrollment.schema';
import { ProgrammeEnrollment, ProgrammeEnrollmentSchema } from '../programme-enrollments/programme-enrollment.schema';
import { Programme, ProgrammeSchema } from '../programmes/programme.schema';
import { User, UserSchema } from '../users/users.schema';
import { Announcement, AnnouncementSchema } from './announcement.schema';
import { AdminAnnouncementsController, AnnouncementsController } from './announcements.controller';
import { AnnouncementsService } from './announcements.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Announcement.name, schema: AnnouncementSchema },
      { name: Course.name, schema: CourseSchema },
      { name: Cohort.name, schema: CohortSchema },
      { name: Programme.name, schema: ProgrammeSchema },
      { name: Enrollment.name, schema: EnrollmentSchema },
      { name: ProgrammeEnrollment.name, schema: ProgrammeEnrollmentSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  providers: [AnnouncementsService],
  controllers: [AdminAnnouncementsController, AnnouncementsController],
  exports: [AnnouncementsService],
})
export class AnnouncementsModule {}
