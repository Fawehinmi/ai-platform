import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Course, CourseSchema } from '../courses/course.schema';
import { Skill, SkillSchema } from './skill.schema';
import { SkillsController } from './skills.controller';
import { SkillsService } from './skills.service';
import { StudentSkillsController } from './student-skills.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Skill.name, schema: SkillSchema },
      { name: Course.name, schema: CourseSchema },
    ]),
  ],
  providers: [SkillsService],
  controllers: [SkillsController, StudentSkillsController],
  exports: [SkillsService],
})
export class SkillsModule {}
