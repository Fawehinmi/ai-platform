import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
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
    ]),
  ],
  providers: [CohortsService],
  controllers: [CohortsController],
  exports: [CohortsService],
})
export class CohortsModule {}
