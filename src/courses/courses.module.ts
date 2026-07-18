import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Course, CourseSchema } from './course.schema';
import { Section, SectionSchema } from '../sections/section.schema';
import { Lesson, LessonSchema } from '../lessons/lesson.schema';
import { Assessment, AssessmentSchema } from '../assessments/assessment.schema';
import { CoursesService } from './courses.service';
import { CoursesController } from './courses.controller';
import { StudentCoursesController } from './student-courses.controller';
import { LearnerLevelsModule } from '../learner-levels/learner-levels.module';

@Module({
    imports: [
        MongooseModule.forFeature([
            { name: Course.name, schema: CourseSchema },
            { name: Section.name, schema: SectionSchema },
            { name: Lesson.name, schema: LessonSchema },
            { name: Assessment.name, schema: AssessmentSchema },
        ]),
        LearnerLevelsModule,
    ],
    providers: [CoursesService],
    controllers: [CoursesController, StudentCoursesController],
    exports: [CoursesService],
})
export class CoursesModule {}
