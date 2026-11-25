import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Course, CourseSchema } from '../courses/course.schema';
import { RecommendationsService } from './recommendations.service';
import { RecommendationsController } from './recommendations.controller';
import { SkillMasteryModule } from '../skill-mastery/skill-mastery.module';
import { EligibilityModule } from '../eligibility/eligibility.module';
import { SkillsModule } from '../skills/skills.module';

@Module({
    imports: [
        MongooseModule.forFeature([{ name: Course.name, schema: CourseSchema }]),
        SkillMasteryModule,
        EligibilityModule,
        SkillsModule,
    ],
    providers: [RecommendationsService],
    controllers: [RecommendationsController],
    exports: [RecommendationsService],
})
export class RecommendationsModule {}
