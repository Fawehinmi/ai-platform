import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { LearnerLevel, LearnerLevelSchema } from './learner-level.schema';
import { LearnerLevelsService } from './learner-levels.service';
import { LearnerLevelsController } from './learner-levels.controller';

@Module({
    imports: [
        MongooseModule.forFeature([
            { name: LearnerLevel.name, schema: LearnerLevelSchema },
        ]),
    ],
    providers: [LearnerLevelsService],
    controllers: [LearnerLevelsController],
    exports: [LearnerLevelsService],
})
export class LearnerLevelsModule {}
