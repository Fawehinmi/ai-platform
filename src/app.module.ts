import { Module, Logger } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { Connection } from 'mongoose';

import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { LearnerLevelsModule } from './learner-levels/learner-levels.module';
import { PlacementQuestionsModule } from './placement-questions/placement-questions.module';
import { CoursesModule } from './courses/courses.module';
import { SectionsModule } from './sections/sections.module';
import { LessonsModule } from './lessons/lessons.module';
import { AssessmentsModule } from './assessments/assessments.module';
import { EnrollmentsModule } from './enrollments/enrollments.module';
import { PaymentsModule } from './payments/payments.module';
import { RewardsModule } from './rewards/rewards.module';
import { SkillsModule } from './skills/skills.module';
import { SkillMasteryModule } from './skill-mastery/skill-mastery.module';
import { EligibilityModule } from './eligibility/eligibility.module';
import { RecommendationsModule } from './recommendations/recommendations.module';
import configuration from './config/configuration';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
    }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        uri: config.get<string>('database.uri'),
        onConnectionCreate: (connection: Connection) => {
          const logger = new Logger('MongoDB');
          connection.on('connected', () => logger.log('Database connected'));
          connection.on('error', (err) => logger.error('Database connection error', err));
          connection.on('disconnected', () => logger.warn('Database disconnected'));
          return connection;
        },
      }),
    }),
    AuthModule,
    UsersModule,
    LearnerLevelsModule,
    PlacementQuestionsModule,
    CoursesModule,
    SectionsModule,
    LessonsModule,
    AssessmentsModule,
    EnrollmentsModule,
    PaymentsModule,
    RewardsModule,
    SkillsModule,
    SkillMasteryModule,
    EligibilityModule,
    RecommendationsModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule { }
