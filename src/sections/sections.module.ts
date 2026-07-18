import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Section, SectionSchema } from './section.schema';
import { Lesson, LessonSchema } from '../lessons/lesson.schema';
import { Assessment, AssessmentSchema } from '../assessments/assessment.schema';
import { SectionsService } from './sections.service';
import { SectionsController } from './sections.controller';
import { StudentSectionsController } from './student-sections.controller';

@Module({
    imports: [
        MongooseModule.forFeature([
            { name: Section.name, schema: SectionSchema },
            { name: Lesson.name, schema: LessonSchema },
            { name: Assessment.name, schema: AssessmentSchema },
        ]),
    ],
    providers: [SectionsService],
    controllers: [SectionsController, StudentSectionsController],
    exports: [SectionsService],
})
export class SectionsModule {}
