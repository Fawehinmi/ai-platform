import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Assessment, AssessmentSchema } from '../assessments/assessment.schema';
import { Course, CourseSchema } from '../courses/course.schema';
import { Lesson, LessonSchema } from '../lessons/lesson.schema';
import { Programme, ProgrammeSchema } from '../programmes/programme.schema';
import { Section, SectionSchema } from '../sections/section.schema';
import { CourseAccessService } from './course-access.service';

@Global()
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Course.name, schema: CourseSchema },
      { name: Section.name, schema: SectionSchema },
      { name: Lesson.name, schema: LessonSchema },
      { name: Assessment.name, schema: AssessmentSchema },
      { name: Programme.name, schema: ProgrammeSchema },
    ]),
  ],
  providers: [CourseAccessService],
  exports: [CourseAccessService],
})
export class AccessModule {}
