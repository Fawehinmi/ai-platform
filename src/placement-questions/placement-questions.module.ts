import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { PlacementQuestion, PlacementQuestionSchema } from './placement-question.schema';
import { PlacementQuestionsService } from './placement-questions.service';
import { PlacementQuestionsController } from './placement-questions.controller';
import { LearnerTestController } from './learner-test.controller';
import { LearnerLevelsModule } from '../learner-levels/learner-levels.module';
import { UsersModule } from '../users/users.module';

@Module({
    imports: [
        MongooseModule.forFeature([
            { name: PlacementQuestion.name, schema: PlacementQuestionSchema },
        ]),
        LearnerLevelsModule,
        UsersModule,
    ],
    providers: [PlacementQuestionsService],
    controllers: [PlacementQuestionsController, LearnerTestController],
    exports: [PlacementQuestionsService],
})
export class PlacementQuestionsModule {}
