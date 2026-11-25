import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { UserRole } from './roles';
import {
  InviteUserDto,
  ListUsersQueryDto,
  StaffQueryDto,
  UpdateRolesDto,
  UpdateStatusDto,
  UpdateUserProfileDto,
} from './user-management.dto';
import { UserManagementService } from './user-management.service';

@UseGuards(AuthGuard, RolesGuard)
@Controller('admin/users')
export class AdminUsersController {
  constructor(private readonly management: UserManagementService) {}

  /** GET /admin/users?search=&role=&status=&page=&limit= */
  @Get()
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  list(@Query() query: ListUsersQueryDto) {
    return this.management.list(query);
  }

  /** GET /admin/users/staff?role=INSTRUCTOR - for pickers. Coordinators can use it too. */
  @Get('staff')
  @Roles(UserRole.ADMIN, UserRole.COORDINATOR)
  @HttpCode(HttpStatus.OK)
  staff(@Query() query: StaffQueryDto) {
    return this.management.listStaff(query.role ?? UserRole.INSTRUCTOR);
  }

  @Post('invite')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.CREATED)
  invite(@Req() req: AuthRequest, @Body() dto: InviteUserDto) {
    return this.management.invite(req.user, dto);
  }

  @Get(':id')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  findOne(@Param('id') id: string) {
    return this.management.findOne(id);
  }

  @Patch(':id/roles')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  updateRoles(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: UpdateRolesDto) {
    return this.management.updateRoles(req.user, id, dto.roles);
  }

  @Patch(':id/status')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  updateStatus(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: UpdateStatusDto) {
    return this.management.updateStatus(req.user, id, dto.isActive);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  updateProfile(@Param('id') id: string, @Body() dto: UpdateUserProfileDto) {
    return this.management.updateProfile(id, dto);
  }

  @Post(':id/student-id')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  issueStudentId(@Param('id') id: string) {
    return this.management.issueStudentId(id);
  }
}
