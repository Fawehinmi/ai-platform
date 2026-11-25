import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { UserIdsDto } from '../common/common.dto';
import { UserRole } from '../users/roles';
import { CohortListQueryDto, CreateCohortDto, UpdateCohortDto } from './cohorts.dto';
import { CohortsService } from './cohorts.service';

@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.COORDINATOR)
@Controller('admin/cohorts')
export class CohortsController {
  constructor(private readonly cohortsService: CohortsService) {}

  @Get()
  list(@Req() req: AuthRequest, @Query() query: CohortListQueryDto) {
    return this.cohortsService.list(req.user, query.programmeId);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@Req() req: AuthRequest, @Body() dto: CreateCohortDto) {
    return this.cohortsService.create(req.user, dto);
  }

  @Get(':id')
  findOne(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.cohortsService.findOne(req.user, id);
  }

  @Patch(':id')
  update(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: UpdateCohortDto) {
    return this.cohortsService.update(req.user, id, dto);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string) {
    return this.cohortsService.remove(id);
  }

  @Put(':id/coordinators')
  @Roles(UserRole.ADMIN)
  setCoordinators(@Param('id') id: string, @Body() dto: UserIdsDto) {
    return this.cohortsService.setCoordinators(id, dto.userIds);
  }
}
