import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Course, CourseSchema } from '../courses/course.schema';
import { EligibilityService } from './eligibility.service';
import { SkillMasteryModule } from '../skill-mastery/skill-mastery.module';
import { SkillsModule } from '../skills/skills.module';

@Module({
    imports: [
        MongooseModule.forFeature([{ name: Course.name, schema: CourseSchema }]),
        SkillMasteryModule,
        SkillsModule,
    ],
    providers: [EligibilityService],
    exports: [EligibilityService],
})
export class EligibilityModule {}
