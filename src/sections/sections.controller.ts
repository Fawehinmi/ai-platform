import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { CourseAccessService } from '../access/course-access.service';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { ReorderBodyDto } from '../common/common.dto';
import { UserRole } from '../users/roles';
import { CreateSectionDto, UpdateSectionDto } from './sections.dto';
import { SectionsService } from './sections.service';

@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR)
@Controller('admin')
export class SectionsController {
  constructor(
    private readonly sectionsService: SectionsService,
    private readonly access: CourseAccessService,
  ) {}

  @Get('courses/:courseId/sections')
  async list(@Req() req: AuthRequest, @Param('courseId') courseId: string) {
    await this.access.assertCourse(req.user, courseId);
    return this.sectionsService.findByCourse(courseId);
  }

  @Post('courses/:courseId/sections')
  @HttpCode(HttpStatus.CREATED)
  async create(@Req() req: AuthRequest, @Param('courseId') courseId: string, @Body() dto: CreateSectionDto) {
    await this.access.assertCourse(req.user, courseId);
    return this.sectionsService.create(courseId, dto);
  }

  @Patch('courses/:courseId/sections/reorder')
  @HttpCode(HttpStatus.NO_CONTENT)
  async reorder(@Req() req: AuthRequest, @Param('courseId') courseId: string, @Body() dto: ReorderBodyDto) {
    await this.access.assertCourse(req.user, courseId);
    await this.sectionsService.reorder(courseId, dto.items);
  }

  @Patch('sections/:sectionId')
  async update(@Req() req: AuthRequest, @Param('sectionId') sectionId: string, @Body() dto: UpdateSectionDto) {
    await this.access.assertSection(req.user, sectionId);
    return this.sectionsService.update(sectionId, dto);
  }

  @Delete('sections/:sectionId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Req() req: AuthRequest, @Param('sectionId') sectionId: string) {
    await this.access.assertSection(req.user, sectionId);
    await this.sectionsService.remove(sectionId);
  }
}
