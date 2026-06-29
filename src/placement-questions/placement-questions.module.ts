import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { PlacementQuestion, PlacementQuestionSchema } from './placement-question.schema';
import { PlacementQuestionsService } from './placement-questions.service';
import { PlacementQuestionsController } from './placement-questions.controller';
import { LearnerLevelsModule } from '../learner-levels/learner-levels.module';

@Module({
    imports: [
        MongooseModule.forFeature([
            { name: PlacementQuestion.name, schema: PlacementQuestionSchema },
        ]),
        LearnerLevelsModule,
    ],
    providers: [PlacementQuestionsService],
    controllers: [PlacementQuestionsController],
    exports: [PlacementQuestionsService],
})
export class PlacementQuestionsModule {}
