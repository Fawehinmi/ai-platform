import { Logger, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { ThrottlerModule } from '@nestjs/throttler';
import { Connection } from 'mongoose';

import { AccessModule } from './access/access.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AssessmentsModule } from './assessments/assessments.module';
import { AuthModule } from './auth/auth.module';
import { CohortsModule } from './cohorts/cohorts.module';
import configuration from './config/configuration';
import { CountersModule } from './counters/counters.module';
import { CoursesModule } from './courses/courses.module';
import { EligibilityModule } from './eligibility/eligibility.module';
import { EnrollmentsModule } from './enrollments/enrollments.module';
import { LearnerLevelsModule } from './learner-levels/learner-levels.module';
import { LessonsModule } from './lessons/lessons.module';
import { PaymentsModule } from './payments/payments.module';
import { PlacementQuestionsModule } from './placement-questions/placement-questions.module';
import { ProgrammesModule } from './programmes/programmes.module';
import { RecommendationsModule } from './recommendations/recommendations.module';
import { RewardsModule } from './rewards/rewards.module';
import { SectionsModule } from './sections/sections.module';
import { SettingsModule } from './settings/settings.module';
import { SkillMasteryModule } from './skill-mastery/skill-mastery.module';
import { SkillsModule } from './skills/skills.module';
import { UsersModule } from './users/users.module';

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
    ThrottlerModule.forRoot({
      throttlers: [{ ttl: 60_000, limit: 60 }],
      errorMessage: 'Too many attempts. Wait a minute and try again.',
    }),
    // Global modules first
    CountersModule,
    SettingsModule,
    UsersModule,
    AccessModule,
    // Features
    AuthModule,
    ProgrammesModule,
    CohortsModule,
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
export class AppModule {}
