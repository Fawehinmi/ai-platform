import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { UserRole } from '../users/roles';
import { CreateReportDto, ListReportsQueryDto, ResolveReportDto } from './discussion-reports.dto';
import { DiscussionReportsService } from './discussion-reports.service';

/** Anyone in a discussion: report a post */
@UseGuards(AuthGuard)
@Controller('discussions/reports')
export class DiscussionReportsController {
  constructor(private readonly reports: DiscussionReportsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  report(@Req() req: AuthRequest, @Body() dto: CreateReportDto) {
    return this.reports.report(req.user, dto);
  }
}

/** Staff: review reports */
@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR)
@Controller('admin/discussion-reports')
export class AdminDiscussionReportsController {
  constructor(private readonly reports: DiscussionReportsService) {}

  @Get()
  list(@Req() req: AuthRequest, @Query() query: ListReportsQueryDto) {
    return this.reports.listForStaff(req.user, query.status);
  }

  @Patch(':id')
  resolve(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: ResolveReportDto) {
    return this.reports.resolve(req.user, id, dto);
  }
}
