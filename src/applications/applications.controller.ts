import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { LearnerGuard } from '../auth/learner.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { UserRole } from '../users/roles';
import {
  AdmitApplicationDto,
  ApplicationDecisionDto,
  CreateApplicationDto,
  ListApplicationsQueryDto,
  StaffNoteDto,
  SubmitPlacementDto,
} from './applications.dto';
import { ApplicationsService } from './applications.service';

/** For applicants */
@UseGuards(AuthGuard, LearnerGuard)
@Controller('applications')
export class ApplicationsController {
  constructor(private readonly applications: ApplicationsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  apply(@Req() req: AuthRequest, @Body() dto: CreateApplicationDto) {
    return this.applications.apply(req.user.sub, dto);
  }

  @Get('mine')
  mine(@Req() req: AuthRequest) {
    return this.applications.mine(req.user.sub);
  }

  @Get(':id')
  findOne(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.applications.findMine(req.user.sub, id);
  }

  @Get(':id/placement-test')
  placementTest(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.applications.placementTest(req.user.sub, id);
  }

  @Post(':id/placement-test')
  @HttpCode(HttpStatus.OK)
  submitPlacement(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: SubmitPlacementDto) {
    return this.applications.submitPlacement(req.user.sub, id, dto);
  }

  @Post(':id/placement-test/skip')
  @HttpCode(HttpStatus.OK)
  skipPlacement(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.applications.skipPlacement(req.user.sub, id);
  }

  @Post(':id/withdraw')
  @HttpCode(HttpStatus.OK)
  withdraw(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.applications.withdraw(req.user.sub, id);
  }

  @Get(':id/letter')
  letter(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.applications.letter(req.user.sub, id);
  }
}

/** For admins and coordinators */
@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.COORDINATOR)
@Controller('admin/applications')
export class AdminApplicationsController {
  constructor(private readonly applications: ApplicationsService) {}

  @Get()
  list(@Req() req: AuthRequest, @Query() query: ListApplicationsQueryDto) {
    return this.applications.list(req.user, query);
  }

  @Get(':id')
  detail(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.applications.detail(req.user, id);
  }

  @Post(':id/admit')
  @HttpCode(HttpStatus.OK)
  admit(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: AdmitApplicationDto) {
    return this.applications.admit(req.user, id, dto);
  }

  @Post(':id/waitlist')
  @HttpCode(HttpStatus.OK)
  waitlist(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: ApplicationDecisionDto) {
    return this.applications.waitlist(req.user, id, dto);
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  reject(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: ApplicationDecisionDto) {
    return this.applications.reject(req.user, id, dto);
  }

  @Patch(':id/note')
  saveNote(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: StaffNoteDto) {
    return this.applications.saveNote(req.user, id, dto.note);
  }
}

/** GET /programmes/:slug/intakes - prices and open cohorts. No sign-in needed. */
@Controller('programmes')
export class ProgrammeIntakesController {
  constructor(private readonly applications: ApplicationsService) {}

  @Get(':slug/intakes')
  intakes(@Param('slug') slug: string) {
    return this.applications.intakes(slug);
  }
}
