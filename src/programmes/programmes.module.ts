import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Cohort, CohortSchema } from '../cohorts/cohort.schema';
import { Course, CourseSchema } from '../courses/course.schema';
import { User, UserSchema } from '../users/users.schema';
import { Programme, ProgrammeSchema } from './programme.schema';
import { AdminProgrammesController, PublicProgrammesController } from './programmes.controller';
import { ProgrammesService } from './programmes.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Programme.name, schema: ProgrammeSchema },
      { name: Course.name, schema: CourseSchema },
      { name: Cohort.name, schema: CohortSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  providers: [ProgrammesService],
  controllers: [AdminProgrammesController, PublicProgrammesController],
  exports: [ProgrammesService],
})
export class ProgrammesModule {}
