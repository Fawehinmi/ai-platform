import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { UserRole } from '../users/roles';
import { ListProgrammeLearnersDto, ProgrammeLearnersService } from './programme-learners.service';

@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.COORDINATOR)
@Controller('admin/programme-enrollments')
export class AdminProgrammeEnrollmentsController {
  constructor(private readonly learners: ProgrammeLearnersService) {}

  /** GET /admin/programme-enrollments?programmeId=&cohortId=&track=&status=&search=&page=&limit= */
  @Get()
  list(@Req() req: AuthRequest, @Query() query: ListProgrammeLearnersDto) {
    return this.learners.list(req.user, query);
  }
}
