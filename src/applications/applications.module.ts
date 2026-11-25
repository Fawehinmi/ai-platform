import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Cohort, CohortSchema } from '../cohorts/cohort.schema';
import { Course, CourseSchema } from '../courses/course.schema';
import { PlacementQuestion, PlacementQuestionSchema } from '../placement-questions/placement-question.schema';
import { ProgrammeEnrollment, ProgrammeEnrollmentSchema } from '../programme-enrollments/programme-enrollment.schema';
import { Programme, ProgrammeSchema } from '../programmes/programme.schema';
import { SkillMasteryModule } from '../skill-mastery/skill-mastery.module';
import { User, UserSchema } from '../users/users.schema';
import { Application, ApplicationSchema } from './application.schema';
import { AdminApplicationsController, ApplicationsController, ProgrammeIntakesController } from './applications.controller';
import { ApplicationsService } from './applications.service';
import { ProgrammePlacementService } from './programme-placement.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Application.name, schema: ApplicationSchema },
      { name: Programme.name, schema: ProgrammeSchema },
      { name: Cohort.name, schema: CohortSchema },
      { name: User.name, schema: UserSchema },
      { name: ProgrammeEnrollment.name, schema: ProgrammeEnrollmentSchema },
      { name: Course.name, schema: CourseSchema },
      { name: PlacementQuestion.name, schema: PlacementQuestionSchema },
    ]),
    SkillMasteryModule,
  ],
  providers: [ApplicationsService, ProgrammePlacementService],
  controllers: [ApplicationsController, AdminApplicationsController, ProgrammeIntakesController],
  exports: [ApplicationsService],
})
export class ApplicationsModule {}
