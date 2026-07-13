import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Assessment, AssessmentSchema } from './assessment.schema';
import { Lesson, LessonSchema } from '../lessons/lesson.schema';
import { PlacementQuestion, PlacementQuestionSchema } from '../placement-questions/placement-question.schema';
import { AssessmentsService } from './assessments.service';
import { AssessmentsController } from './assessments.controller';

@Module({
    imports: [
        MongooseModule.forFeature([
            { name: Assessment.name, schema: AssessmentSchema },
            { name: Lesson.name, schema: LessonSchema },
            { name: PlacementQuestion.name, schema: PlacementQuestionSchema },
        ]),
    ],
    providers: [AssessmentsService],
    controllers: [AssessmentsController],
    exports: [AssessmentsService],
})
export class AssessmentsModule {}
