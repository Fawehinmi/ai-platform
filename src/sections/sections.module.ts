import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Assessment, AssessmentSchema } from '../assessments/assessment.schema';
import { QuizAttempt, QuizAttemptSchema } from '../assessments/quiz-attempt.schema';
import { Lesson, LessonSchema } from '../lessons/lesson.schema';
import { PlacementQuestion, PlacementQuestionSchema } from '../placement-questions/placement-question.schema';
import { Section, SectionSchema } from './section.schema';
import { SectionsController } from './sections.controller';
import { SectionsService } from './sections.service';
import { StudentSectionsController } from './student-sections.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Section.name, schema: SectionSchema },
      { name: Lesson.name, schema: LessonSchema },
      { name: Assessment.name, schema: AssessmentSchema },
      { name: PlacementQuestion.name, schema: PlacementQuestionSchema },
      { name: QuizAttempt.name, schema: QuizAttemptSchema },
    ]),
  ],
  providers: [SectionsService],
  controllers: [SectionsController, StudentSectionsController],
  exports: [SectionsService],
})
export class SectionsModule {}
