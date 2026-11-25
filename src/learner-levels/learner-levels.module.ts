import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Course, CourseSchema } from '../courses/course.schema';
import { LearnerLevel, LearnerLevelSchema } from './learner-level.schema';
import { PublicLearnerLevelsController } from './learner-levels-public.controller';
import { LearnerLevelsController } from './learner-levels.controller';
import { LearnerLevelsService } from './learner-levels.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: LearnerLevel.name, schema: LearnerLevelSchema },
      { name: Course.name, schema: CourseSchema },
    ]),
  ],
  providers: [LearnerLevelsService],
  controllers: [LearnerLevelsController, PublicLearnerLevelsController],
  exports: [LearnerLevelsService],
})
export class LearnerLevelsModule {}
