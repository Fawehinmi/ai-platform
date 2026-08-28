import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { PlacementQuestion, PlacementQuestionSchema } from './placement-question.schema';
import { PlacementQuestionsService } from './placement-questions.service';
import { PlacementQuestionsController } from './placement-questions.controller';
import { LearnerTestController } from './learner-test.controller';
import { LearnerLevelsModule } from '../learner-levels/learner-levels.module';
import { UsersModule } from '../users/users.module';
import { SkillMasteryModule } from '../skill-mastery/skill-mastery.module';
import { SkillsModule } from '../skills/skills.module';

@Module({
    imports: [
        MongooseModule.forFeature([
            { name: PlacementQuestion.name, schema: PlacementQuestionSchema },
        ]),
        LearnerLevelsModule,
        UsersModule,
        SkillMasteryModule,
        SkillsModule,
    ],
    providers: [PlacementQuestionsService],
    controllers: [PlacementQuestionsController, LearnerTestController],
    exports: [PlacementQuestionsService],
})
export class PlacementQuestionsModule {}
