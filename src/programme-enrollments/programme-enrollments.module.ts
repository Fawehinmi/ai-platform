import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Application, ApplicationSchema } from '../applications/application.schema';
import { Cohort, CohortSchema } from '../cohorts/cohort.schema';
import { PaymentsModule } from '../payments/payments.module';
import { Programme, ProgrammeSchema } from '../programmes/programme.schema';
import { User, UserSchema } from '../users/users.schema';
import { AdminProgrammeEnrollmentsController } from './admin-programme-enrollments.controller';
import { ProgrammeCheckoutController } from './programme-checkout.controller';
import { ProgrammeCheckoutService } from './programme-checkout.service';
import { ProgrammeEnrollment, ProgrammeEnrollmentSchema } from './programme-enrollment.schema';
import { ProgrammeEnrollmentsService } from './programme-enrollments.service';
import { ProgrammeLearnersService } from './programme-learners.service';
import { RemindersService } from './reminders.service';

/** Global: applications, payments and course access all use it. */
@Global()
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ProgrammeEnrollment.name, schema: ProgrammeEnrollmentSchema },
      { name: Programme.name, schema: ProgrammeSchema },
      { name: Cohort.name, schema: CohortSchema },
      { name: Application.name, schema: ApplicationSchema },
      { name: User.name, schema: UserSchema },
    ]),
    PaymentsModule,
  ],
  providers: [ProgrammeEnrollmentsService, ProgrammeCheckoutService, ProgrammeLearnersService, RemindersService],
  controllers: [ProgrammeCheckoutController, AdminProgrammeEnrollmentsController],
  exports: [ProgrammeEnrollmentsService, ProgrammeCheckoutService, MongooseModule],
})
export class ProgrammeEnrollmentsModule {}
