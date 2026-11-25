import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Cohort, CohortSchema } from '../cohorts/cohort.schema';
import { Course, CourseSchema } from '../courses/course.schema';
import { Lesson, LessonSchema } from '../lessons/lesson.schema';
import { Programme, ProgrammeSchema } from '../programmes/programme.schema';
import { Section, SectionSchema } from '../sections/section.schema';
import { User, UserSchema } from '../users/users.schema';
import { Enquiry, EnquirySchema } from './enquiry.schema';
import { SiteContent, SiteContentSchema } from './site-content.schema';
import { AdminEnquiriesController, AdminSiteContentController, PublicWebsiteController } from './website.controller';
import { WebsiteService } from './website.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: SiteContent.name, schema: SiteContentSchema },
      { name: Enquiry.name, schema: EnquirySchema },
      { name: Course.name, schema: CourseSchema },
      { name: Section.name, schema: SectionSchema },
      { name: Lesson.name, schema: LessonSchema },
      { name: Programme.name, schema: ProgrammeSchema },
      { name: Cohort.name, schema: CohortSchema },
      { name: User.name, schema: UserSchema },
    ]),
  ],
  providers: [WebsiteService],
  controllers: [PublicWebsiteController, AdminSiteContentController, AdminEnquiriesController],
  exports: [WebsiteService],
})
export class WebsiteModule {}
