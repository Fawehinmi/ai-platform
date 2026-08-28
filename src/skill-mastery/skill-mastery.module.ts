import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import {
    LearnerSkillMastery,
    LearnerSkillMasterySchema,
} from './learner-skill-mastery.schema';
import { SkillMasteryService } from './skill-mastery.service';
import { SkillMasteryController } from './skill-mastery.controller';

@Module({
    imports: [
        MongooseModule.forFeature([
            { name: LearnerSkillMastery.name, schema: LearnerSkillMasterySchema },
        ]),
    ],
    providers: [SkillMasteryService],
    controllers: [SkillMasteryController],
    exports: [SkillMasteryService],
})
export class SkillMasteryModule {}
