import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Application, ApplicationSchema } from '../applications/application.schema';
import { ProgrammeEnrollment, ProgrammeEnrollmentSchema } from '../programme-enrollments/programme-enrollment.schema';
import { Programme, ProgrammeSchema } from '../programmes/programme.schema';
import { User, UserSchema } from '../users/users.schema';
import { Cohort, CohortSchema } from './cohort.schema';
import { CohortsController } from './cohorts.controller';
import { CohortsService } from './cohorts.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Cohort.name, schema: CohortSchema },
      { name: Programme.name, schema: ProgrammeSchema },
      { name: User.name, schema: UserSchema },
      { name: Application.name, schema: ApplicationSchema },
      { name: ProgrammeEnrollment.name, schema: ProgrammeEnrollmentSchema },
    ]),
  ],
  providers: [CohortsService],
  controllers: [CohortsController],
  exports: [CohortsService],
})
export class CohortsModule {}
