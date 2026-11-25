import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Enrollment, EnrollmentSchema } from './enrollment.schema';
import { EnrollmentsService } from './enrollments.service';
import { EnrollmentsController, EnrollmentsWebhookController } from './enrollments.controller';
import { Course, CourseSchema } from '../courses/course.schema';
import { Lesson, LessonSchema } from '../lessons/lesson.schema';
import { Assessment, AssessmentSchema } from '../assessments/assessment.schema';
import { QuizAttempt, QuizAttemptSchema } from '../assessments/quiz-attempt.schema';
import { PaymentsModule } from '../payments/payments.module';
import { RewardsModule } from '../rewards/rewards.module';
import { UsersModule } from '../users/users.module';
import { EligibilityModule } from '../eligibility/eligibility.module';
import { SkillMasteryModule } from '../skill-mastery/skill-mastery.module';

@Module({
    imports: [
        MongooseModule.forFeature([
            { name: Enrollment.name, schema: EnrollmentSchema },
            { name: Course.name, schema: CourseSchema },
            { name: Lesson.name, schema: LessonSchema },
            { name: Assessment.name, schema: AssessmentSchema },
            { name: QuizAttempt.name, schema: QuizAttemptSchema },
        ]),
        PaymentsModule,
        RewardsModule,
        UsersModule,
        EligibilityModule,
        SkillMasteryModule,
    ],
    providers: [EnrollmentsService],
    controllers: [EnrollmentsController, EnrollmentsWebhookController],
    exports: [EnrollmentsService],
})
export class EnrollmentsModule {}
