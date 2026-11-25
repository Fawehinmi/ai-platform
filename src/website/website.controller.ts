import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { UserRole } from '../users/roles';
import { CreateEnquiryDto, ListEnquiriesQueryDto, UpdateEnquiryDto, UpdateSiteContentDto } from './website.dto';
import { WebsiteService } from './website.service';

/** The public website. No sign-in, nothing private. */
@Controller('public')
export class PublicWebsiteController {
  constructor(private readonly website: WebsiteService) {}

  @Get('site')
  site() {
    return this.website.site();
  }

  @Get('home')
  home() {
    return this.website.home();
  }

  @Get('cohorts')
  cohorts() {
    return this.website.upcomingCohorts();
  }

  @Get('courses')
  courses() {
    return this.website.shortCourses();
  }

  @Get('courses/:id')
  course(@Param('id') id: string) {
    return this.website.shortCourse(id);
  }

  @Post('enquiries')
  @HttpCode(HttpStatus.CREATED)
  enquire(@Body() dto: CreateEnquiryDto) {
    return this.website.createEnquiry(dto);
  }
}

/** Admins: website words */
@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('admin/site-content')
export class AdminSiteContentController {
  constructor(private readonly website: WebsiteService) {}

  @Get()
  get() {
    return this.website.content();
  }

  @Put()
  update(@Body() dto: UpdateSiteContentDto) {
    return this.website.updateContent(dto);
  }
}

/** Admins and coordinators: the contact form inbox */
@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.COORDINATOR)
@Controller('admin/enquiries')
export class AdminEnquiriesController {
  constructor(private readonly website: WebsiteService) {}

  @Get()
  list(@Query() query: ListEnquiriesQueryDto) {
    return this.website.listEnquiries(query);
  }

  @Patch(':id')
  update(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: UpdateEnquiryDto) {
    return this.website.updateEnquiry(req.user, id, dto);
  }
}
