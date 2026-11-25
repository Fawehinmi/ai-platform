import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { UserRole } from '../users/roles';
import { CreateAnnouncementDto, ListAnnouncementsQueryDto, UpdateAnnouncementDto } from './announcements.dto';
import { AnnouncementsService } from './announcements.service';

/** Staff: post and manage announcements */
@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR)
@Controller('admin/announcements')
export class AdminAnnouncementsController {
  constructor(private readonly announcements: AnnouncementsService) {}

  @Get()
  list(@Req() req: AuthRequest, @Query() query: ListAnnouncementsQueryDto) {
    return this.announcements.listForStaff(req.user, query);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@Req() req: AuthRequest, @Body() dto: CreateAnnouncementDto) {
    return this.announcements.create(req.user, dto);
  }

  @Patch(':id')
  update(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: UpdateAnnouncementDto) {
    return this.announcements.update(req.user, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.announcements.remove(req.user, id);
  }
}

/** Everyone signed in: announcements meant for them */
@UseGuards(AuthGuard)
@Controller('announcements')
export class AnnouncementsController {
  constructor(private readonly announcements: AnnouncementsService) {}

  @Get()
  list(@Req() req: AuthRequest, @Query() query: ListAnnouncementsQueryDto) {
    return this.announcements.listMine(req.user.sub, req.user.roles, query);
  }

  @Get(':id')
  findOne(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.announcements.findOne(req.user.sub, req.user.roles, id);
  }
}
