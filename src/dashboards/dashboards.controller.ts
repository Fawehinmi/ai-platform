import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { LearnerGuard } from '../auth/learner.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { UserRole } from '../users/roles';
import { DashboardsService } from './dashboards.service';

@UseGuards(AuthGuard, LearnerGuard)
@Controller('dashboard')
export class LearnerDashboardController {
  constructor(private readonly dashboards: DashboardsService) {}

  @Get('learner')
  learner(@Req() req: AuthRequest) {
    return this.dashboards.learner(req.user);
  }
}

@UseGuards(AuthGuard, RolesGuard)
@Controller('admin/dashboard')
export class AdminDashboardController {
  constructor(private readonly dashboards: DashboardsService) {}

  @Get('teaching')
  @Roles(UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR)
  teaching(@Req() req: AuthRequest) {
    return this.dashboards.teaching(req.user);
  }

  @Get('overview')
  @Roles(UserRole.ADMIN)
  overview() {
    return this.dashboards.overview();
  }

  @Get('reports/payments')
  @Roles(UserRole.ADMIN)
  payments(@Query('from') from?: string, @Query('to') to?: string) {
    const valid = (value?: string) => (value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined);
    return this.dashboards.paymentsReport(valid(from), valid(to));
  }
}
