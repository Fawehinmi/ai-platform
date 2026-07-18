import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Lesson, LessonSchema } from './lesson.schema';
import { Assessment, AssessmentSchema } from '../assessments/assessment.schema';
import { LessonsService } from './lessons.service';
import { LessonsController } from './lessons.controller';
import { StudentLessonsController, StudentLessonDetailsController } from './student-lessons.controller';

@Module({
    imports: [
        MongooseModule.forFeature([
            { name: Lesson.name, schema: LessonSchema },
            { name: Assessment.name, schema: AssessmentSchema },
        ]),
    ],
    providers: [LessonsService],
    controllers: [LessonsController, StudentLessonsController, StudentLessonDetailsController],
    exports: [LessonsService],
})
export class LessonsModule {}
