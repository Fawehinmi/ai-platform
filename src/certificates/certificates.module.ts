import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ActivitiesModule } from '../activities/activities.module';
import { ClassSessionsModule } from '../class-sessions/class-sessions.module';
import { Course, CourseSchema } from '../courses/course.schema';
import { Enrollment, EnrollmentSchema } from '../enrollments/enrollment.schema';
import { Lesson, LessonSchema } from '../lessons/lesson.schema';
import { ProgrammeEnrollment, ProgrammeEnrollmentSchema } from '../programme-enrollments/programme-enrollment.schema';
import { Programme, ProgrammeSchema } from '../programmes/programme.schema';
import { User, UserSchema } from '../users/users.schema';
import { Certificate, CertificateSchema } from './certificate.schema';
import { AdminCertificatesController, AdminProgressionController, LearnerCertificatesController, PublicCertificatesController } from './certificates.controller';
import { CertificatesService } from './certificates.service';
import { CompletionService } from './completion.service';
import { ProgressionService } from './progression.service';

@Module({
  imports: [
    ActivitiesModule,
    ClassSessionsModule,
    MongooseModule.forFeature([
      { name: Certificate.name, schema: CertificateSchema },
      { name: Course.name, schema: CourseSchema },
      { name: Lesson.name, schema: LessonSchema },
      { name: Enrollment.name, schema: EnrollmentSchema },
      { name: ProgrammeEnrollment.name, schema: ProgrammeEnrollmentSchema },
      { name: Programme.name, schema: ProgrammeSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  providers: [CertificatesService, CompletionService, ProgressionService],
  controllers: [LearnerCertificatesController, PublicCertificatesController, AdminCertificatesController, AdminProgressionController],
  exports: [CertificatesService, CompletionService],
})
export class CertificatesModule {}
