import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Cohort, CohortSchema } from '../cohorts/cohort.schema';
import { Course, CourseSchema } from '../courses/course.schema';
import { ProgrammeEnrollment, ProgrammeEnrollmentSchema } from '../programme-enrollments/programme-enrollment.schema';
import { User, UserSchema } from '../users/users.schema';
import { AttendanceRecord, AttendanceRecordSchema } from './attendance-record.schema';
import { ClassSession, ClassSessionSchema } from './class-session.schema';
import { AdminClassSessionsController, LearnerClassSessionsController } from './class-sessions.controller';
import { ClassSessionsService } from './class-sessions.service';
import { CohortAccessService } from './cohort-access.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ClassSession.name, schema: ClassSessionSchema },
      { name: AttendanceRecord.name, schema: AttendanceRecordSchema },
      { name: Cohort.name, schema: CohortSchema },
      { name: Course.name, schema: CourseSchema },
      { name: ProgrammeEnrollment.name, schema: ProgrammeEnrollmentSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  providers: [ClassSessionsService, CohortAccessService],
  controllers: [AdminClassSessionsController, LearnerClassSessionsController],
  exports: [ClassSessionsService, CohortAccessService],
})
export class ClassSessionsModule {}
