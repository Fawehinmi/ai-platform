import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Cohort, CohortSchema } from '../cohorts/cohort.schema';
import { Course, CourseSchema } from '../courses/course.schema';
import { Enrollment, EnrollmentSchema } from '../enrollments/enrollment.schema';
import { ProgrammeEnrollment, ProgrammeEnrollmentSchema } from '../programme-enrollments/programme-enrollment.schema';
import { LearnerAccessService } from './learner-access.service';

/** Global: lessons, quizzes and enrollments all ask it whether a learner may open a course. */
@Global()
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Enrollment.name, schema: EnrollmentSchema },
      { name: Course.name, schema: CourseSchema },
      { name: ProgrammeEnrollment.name, schema: ProgrammeEnrollmentSchema },
      { name: Cohort.name, schema: CohortSchema },
    ]),
  ],
  providers: [LearnerAccessService],
  exports: [LearnerAccessService],
})
export class LearnerAccessModule {}
