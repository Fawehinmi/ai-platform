import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { ReorderBodyDto, UserIdsDto } from '../common/common.dto';
import { UserRole } from '../users/roles';
import { CoursePlacementDto, CourseListQueryDto, CreateCourseDto, UpdateCourseDto } from './courses.dto';
import { CoursesService } from './courses.service';

@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR)
@Controller('admin/courses')
export class CoursesController {
  constructor(private readonly coursesService: CoursesService) {}

  @Get()
  list(@Req() req: AuthRequest, @Query() query: CourseListQueryDto) {
    return this.coursesService.listForStaff(req.user, query);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@Req() req: AuthRequest, @Body() dto: CreateCourseDto) {
    return this.coursesService.create(req.user, dto);
  }

  /** Catalog order. Admins only. Declared before :courseId so "reorder" isn't read as an id. */
  @Patch('reorder')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  reorder(@Body() dto: ReorderBodyDto) {
    return this.coursesService.reorder(dto.items);
  }

  @Get(':courseId')
  findOne(@Req() req: AuthRequest, @Param('courseId') courseId: string) {
    return this.coursesService.findOneForStaff(req.user, courseId);
  }

  @Patch(':courseId')
  update(@Req() req: AuthRequest, @Param('courseId') courseId: string, @Body() dto: UpdateCourseDto) {
    return this.coursesService.update(req.user, courseId, dto);
  }

  @Delete(':courseId')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Req() req: AuthRequest, @Param('courseId') courseId: string) {
    return this.coursesService.remove(req.user, courseId);
  }

  @Patch(':courseId/publish')
  togglePublish(@Req() req: AuthRequest, @Param('courseId') courseId: string) {
    return this.coursesService.togglePublish(req.user, courseId);
  }

  @Put(':courseId/instructors')
  setInstructors(@Req() req: AuthRequest, @Param('courseId') courseId: string, @Body() dto: UserIdsDto) {
    return this.coursesService.setInstructors(req.user, courseId, dto.userIds);
  }

  @Patch(':courseId/placement')
  setPlacement(@Req() req: AuthRequest, @Param('courseId') courseId: string, @Body() dto: CoursePlacementDto) {
    return this.coursesService.setPlacement(req.user, courseId, dto);
  }

  @Post(':courseId/thumbnail')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } }))
  uploadThumbnail(@Req() req: AuthRequest, @Param('courseId') courseId: string, @UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('Choose an image to upload.');
    if (!file.mimetype.startsWith('image/')) throw new BadRequestException('The thumbnail must be an image.');
    return this.coursesService.uploadThumbnail(req.user, courseId, file);
  }
}
