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
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { CourseAccessService } from '../access/course-access.service';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { ReorderBodyDto } from '../common/common.dto';
import { UserRole } from '../users/roles';
import { CreateLessonDto, LessonAttachmentDto, UpdateLessonAttachmentDto, UpdateLessonDto } from './lessons.dto';
import { LessonsService } from './lessons.service';

@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR)
@Controller('admin')
export class LessonsController {
  constructor(
    private readonly lessonsService: LessonsService,
    private readonly access: CourseAccessService,
  ) {}

  @Get('sections/:sectionId/lessons')
  async list(@Req() req: AuthRequest, @Param('sectionId') sectionId: string) {
    await this.access.assertSection(req.user, sectionId);
    return this.lessonsService.findBySection(sectionId);
  }

  /** The course comes from the module, not from the request body. */
  @Post('sections/:sectionId/lessons')
  @HttpCode(HttpStatus.CREATED)
  async create(@Req() req: AuthRequest, @Param('sectionId') sectionId: string, @Body() dto: CreateLessonDto) {
    const courseId = await this.access.assertSection(req.user, sectionId);
    return this.lessonsService.create(sectionId, courseId, dto);
  }

  @Patch('sections/:sectionId/lessons/reorder')
  @HttpCode(HttpStatus.NO_CONTENT)
  async reorder(@Req() req: AuthRequest, @Param('sectionId') sectionId: string, @Body() dto: ReorderBodyDto) {
    await this.access.assertSection(req.user, sectionId);
    await this.lessonsService.reorder(sectionId, dto.items);
  }

  @Get('lessons/:lessonId')
  async findOne(@Req() req: AuthRequest, @Param('lessonId') lessonId: string) {
    await this.access.assertLesson(req.user, lessonId);
    return this.lessonsService.findOne(lessonId);
  }

  @Patch('lessons/:lessonId')
  async update(@Req() req: AuthRequest, @Param('lessonId') lessonId: string, @Body() dto: UpdateLessonDto) {
    await this.access.assertLesson(req.user, lessonId);
    return this.lessonsService.update(lessonId, dto);
  }

  @Delete('lessons/:lessonId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Req() req: AuthRequest, @Param('lessonId') lessonId: string) {
    await this.access.assertLesson(req.user, lessonId);
    await this.lessonsService.remove(lessonId);
  }

  @Post('lessons/:lessonId/attachments')
  @HttpCode(HttpStatus.CREATED)
  async addAttachment(@Req() req: AuthRequest, @Param('lessonId') lessonId: string, @Body() dto: LessonAttachmentDto) {
    await this.access.assertLesson(req.user, lessonId);
    return this.lessonsService.addAttachment(lessonId, dto);
  }

  @Patch('lessons/:lessonId/attachments/:attachmentId')
  async updateAttachment(
    @Req() req: AuthRequest,
    @Param('lessonId') lessonId: string,
    @Param('attachmentId') attachmentId: string,
    @Body() dto: UpdateLessonAttachmentDto,
  ) {
    await this.access.assertLesson(req.user, lessonId);
    return this.lessonsService.updateAttachment(lessonId, attachmentId, dto);
  }

  @Delete('lessons/:lessonId/attachments/:attachmentId')
  async removeAttachment(@Req() req: AuthRequest, @Param('lessonId') lessonId: string, @Param('attachmentId') attachmentId: string) {
    await this.access.assertLesson(req.user, lessonId);
    return this.lessonsService.removeAttachment(lessonId, attachmentId);
  }

  /** Older server-side upload. New screens use /admin/uploads/sign and upload straight to Cloudinary. */
  @Post('lessons/:lessonId/upload')
  @UseInterceptors(FileInterceptor('file', { storage: memoryStorage(), limits: { fileSize: 100 * 1024 * 1024 } }))
  async upload(
    @Req() req: AuthRequest,
    @Param('lessonId') lessonId: string,
    @UploadedFile() file: Express.Multer.File,
    @Body('type') type: string,
  ) {
    if (!file) throw new BadRequestException('Choose a file to upload.');
    if (type !== 'video' && type !== 'file') throw new BadRequestException('The upload type must be video or file.');
    await this.access.assertLesson(req.user, lessonId);
    return this.lessonsService.uploadFile(lessonId, file, type);
  }
}
