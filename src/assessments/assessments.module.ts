import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Enrollment, EnrollmentSchema } from '../enrollments/enrollment.schema';
import { Lesson, LessonSchema } from '../lessons/lesson.schema';
import { PlacementQuestion, PlacementQuestionSchema } from '../placement-questions/placement-question.schema';
import { Assessment, AssessmentSchema } from './assessment.schema';
import { AssessmentsController } from './assessments.controller';
import { AssessmentsService } from './assessments.service';
import { QuizAttempt, QuizAttemptSchema } from './quiz-attempt.schema';
import { StudentQuizzesController } from './student-quizzes.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Assessment.name, schema: AssessmentSchema },
      { name: Lesson.name, schema: LessonSchema },
      { name: PlacementQuestion.name, schema: PlacementQuestionSchema },
      { name: QuizAttempt.name, schema: QuizAttemptSchema },
      { name: Enrollment.name, schema: EnrollmentSchema },
    ]),
  ],
  providers: [AssessmentsService],
  controllers: [AssessmentsController, StudentQuizzesController],
  exports: [AssessmentsService, MongooseModule],
})
export class AssessmentsModule {}
