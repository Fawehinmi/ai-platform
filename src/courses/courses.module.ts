import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Assessment, AssessmentSchema } from '../assessments/assessment.schema';
import { QuizAttempt, QuizAttemptSchema } from '../assessments/quiz-attempt.schema';
import { Enrollment, EnrollmentSchema } from '../enrollments/enrollment.schema';
import { LearnerLevelsModule } from '../learner-levels/learner-levels.module';
import { Lesson, LessonSchema } from '../lessons/lesson.schema';
import { PlacementQuestion, PlacementQuestionSchema } from '../placement-questions/placement-question.schema';
import { Programme, ProgrammeSchema } from '../programmes/programme.schema';
import { Section, SectionSchema } from '../sections/section.schema';
import { User, UserSchema } from '../users/users.schema';
import { Course, CourseSchema } from './course.schema';
import { CoursesController } from './courses.controller';
import { CoursesService } from './courses.service';
import { StudentCoursesController } from './student-courses.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Course.name, schema: CourseSchema },
      { name: Section.name, schema: SectionSchema },
      { name: Lesson.name, schema: LessonSchema },
      { name: Assessment.name, schema: AssessmentSchema },
      { name: PlacementQuestion.name, schema: PlacementQuestionSchema },
      { name: QuizAttempt.name, schema: QuizAttemptSchema },
      { name: Enrollment.name, schema: EnrollmentSchema },
      { name: Programme.name, schema: ProgrammeSchema },
      { name: User.name, schema: UserSchema },
    ]),
    LearnerLevelsModule,
  ],
  providers: [CoursesService],
  controllers: [CoursesController, StudentCoursesController],
  exports: [CoursesService],
})
export class CoursesModule {}
