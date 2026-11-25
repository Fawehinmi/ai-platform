import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsMongoId, IsOptional, Max, Min } from 'class-validator';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { UserRole } from '../users/roles';
import { DiscussionStaffService } from './discussion-staff.service';

class StaffThreadsQueryDto {
  @IsOptional() @IsMongoId() courseId?: string;
  @IsOptional() @IsMongoId() cohortId?: string;
  @IsOptional() @IsIn(['unanswered', 'all']) filter?: 'unanswered' | 'all';
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(500) page?: number;
}

/** Staff: every thread in the spaces they look after */
@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR)
@Controller('admin/discussions')
export class AdminDiscussionsController {
  constructor(private readonly staff: DiscussionStaffService) {}

  @Get()
  list(@Req() req: AuthRequest, @Query() query: StaffThreadsQueryDto) {
    return this.staff.list(req.user, query);
  }

  @Get('spaces')
  spaces(@Req() req: AuthRequest) {
    return this.staff.spaces(req.user);
  }
}
