import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put, Req, UseGuards } from '@nestjs/common';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { UserIdsDto } from '../common/common.dto';
import { UserRole } from '../users/roles';
import { CreateProgrammeDto, ProgrammeLevelDto, UpdateProgrammeDto, UpdateProgrammeLevelDto } from './programmes.dto';
import { ProgrammesService } from './programmes.service';

@UseGuards(AuthGuard, RolesGuard)
@Controller('admin/programmes')
export class AdminProgrammesController {
  constructor(private readonly programmesService: ProgrammesService) {}

  @Get()
  @Roles(UserRole.ADMIN, UserRole.COORDINATOR)
  list(@Req() req: AuthRequest) {
    return this.programmesService.list(req.user);
  }

  @Post()
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.CREATED)
  create(@Body() dto: CreateProgrammeDto) {
    return this.programmesService.create(dto);
  }

  @Get(':id')
  @Roles(UserRole.ADMIN, UserRole.COORDINATOR)
  findOne(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.programmesService.findOne(req.user, id);
  }

  @Patch(':id')
  @Roles(UserRole.ADMIN)
  update(@Param('id') id: string, @Body() dto: UpdateProgrammeDto) {
    return this.programmesService.update(id, dto);
  }

  @Delete(':id')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('id') id: string) {
    return this.programmesService.remove(id);
  }

  @Patch(':id/publish')
  @Roles(UserRole.ADMIN)
  togglePublish(@Param('id') id: string) {
    return this.programmesService.togglePublish(id);
  }

  @Put(':id/coordinators')
  @Roles(UserRole.ADMIN)
  setCoordinators(@Param('id') id: string, @Body() dto: UserIdsDto) {
    return this.programmesService.setCoordinators(id, dto.userIds);
  }

  @Post(':id/levels')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.CREATED)
  addLevel(@Param('id') id: string, @Body() dto: ProgrammeLevelDto) {
    return this.programmesService.addLevel(id, dto);
  }

  @Patch(':id/levels/:levelId')
  @Roles(UserRole.ADMIN)
  updateLevel(@Param('id') id: string, @Param('levelId') levelId: string, @Body() dto: UpdateProgrammeLevelDto) {
    return this.programmesService.updateLevel(id, levelId, dto);
  }

  @Delete(':id/levels/:levelId')
  @Roles(UserRole.ADMIN)
  removeLevel(@Param('id') id: string, @Param('levelId') levelId: string) {
    return this.programmesService.removeLevel(id, levelId);
  }
}

/** Public programme pages. No sign-in needed. */
@Controller('programmes')
export class PublicProgrammesController {
  constructor(private readonly programmesService: ProgrammesService) {}

  @Get()
  list() {
    return this.programmesService.listPublished();
  }

  @Get(':slug')
  findOne(@Param('slug') slug: string) {
    return this.programmesService.findPublishedBySlug(slug);
  }
}
