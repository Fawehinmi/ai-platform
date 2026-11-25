import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Assessment, AssessmentSchema } from '../assessments/assessment.schema';
import { QuizAttempt, QuizAttemptSchema } from '../assessments/quiz-attempt.schema';
import { Enrollment, EnrollmentSchema } from '../enrollments/enrollment.schema';
import { PlacementQuestion, PlacementQuestionSchema } from '../placement-questions/placement-question.schema';
import { Section, SectionSchema } from '../sections/section.schema';
import { Lesson, LessonSchema } from './lesson.schema';
import { LessonsController } from './lessons.controller';
import { LessonsService } from './lessons.service';
import { StudentLessonDetailsController, StudentLessonsController } from './student-lessons.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Lesson.name, schema: LessonSchema },
      { name: Section.name, schema: SectionSchema },
      { name: Assessment.name, schema: AssessmentSchema },
      { name: PlacementQuestion.name, schema: PlacementQuestionSchema },
      { name: QuizAttempt.name, schema: QuizAttemptSchema },
      { name: Enrollment.name, schema: EnrollmentSchema },
    ]),
  ],
  providers: [LessonsService],
  controllers: [LessonsController, StudentLessonsController, StudentLessonDetailsController],
  exports: [LessonsService],
})
export class LessonsModule {}
