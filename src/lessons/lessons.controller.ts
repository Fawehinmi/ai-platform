import {
    Body,
    Controller,
    Delete,
    Get,
    HttpCode,
    HttpStatus,
    Param,
    Patch,
    Post,
    UploadedFile,
    UseGuards,
    UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { LessonsService } from './lessons.service';
import { CreateLessonDto, UpdateLessonDto, ReorderLessonsDto } from './lessons.dto';
import { AuthGuard } from 'src/auth/auth.guard';
import { RolesGuard } from 'src/auth/roles.guard';
import { Roles } from 'src/auth/roles.decorator';
import { UserRole } from 'src/users/users.schema';
import { BadRequestException } from '@nestjs/common';

const MB = 1024 * 1024;

@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('admin')
export class LessonsController {
    constructor(private readonly lessonsService: LessonsService) { }

    // GET /admin/sections/:sectionId/lessons
    @Get('sections/:sectionId/lessons')
    @HttpCode(HttpStatus.OK)
    findBySection(@Param('sectionId') sectionId: string) {
        return this.lessonsService.findBySection(sectionId);
    }

    // POST /admin/sections/:sectionId/lessons  — needs courseId in body
    @Post('sections/:sectionId/lessons')
    @HttpCode(HttpStatus.CREATED)
    create(
        @Param('sectionId') sectionId: string,
        @Body() body: CreateLessonDto & { courseId: string },
    ) {
        const { courseId, ...dto } = body;
        return this.lessonsService.create(sectionId, courseId, dto);
    }

    // PATCH /admin/sections/:sectionId/lessons/reorder
    @Patch('sections/:sectionId/lessons/reorder')
    @HttpCode(HttpStatus.OK)
    reorder(
        @Param('sectionId') sectionId: string,
        @Body() dto: ReorderLessonsDto,
    ) {
        return this.lessonsService.reorder(sectionId, dto.items);
    }

    // GET /admin/lessons/:lessonId
    @Get('lessons/:lessonId')
    @HttpCode(HttpStatus.OK)
    findOne(@Param('lessonId') lessonId: string) {
        return this.lessonsService.findOne(lessonId);
    }

    // PATCH /admin/lessons/:lessonId
    @Patch('lessons/:lessonId')
    @HttpCode(HttpStatus.OK)
    update(@Param('lessonId') lessonId: string, @Body() dto: UpdateLessonDto) {
        return this.lessonsService.update(lessonId, dto);
    }

    // DELETE /admin/lessons/:lessonId
    @Delete('lessons/:lessonId')
    @HttpCode(HttpStatus.NO_CONTENT)
    remove(@Param('lessonId') lessonId: string) {
        return this.lessonsService.remove(lessonId);
    }

    // POST /admin/lessons/:lessonId/upload
    @Post('lessons/:lessonId/upload')
    @HttpCode(HttpStatus.OK)
    @UseInterceptors(
        FileInterceptor('file', {
            storage: memoryStorage(),
            limits: { fileSize: 500 * MB }, // permissive limit; per-type check below
        }),
    )
    async uploadFile(
        @Param('lessonId') lessonId: string,
        @UploadedFile() file: Express.Multer.File,
        @Body('type') type: string,
    ) {
        if (!file) throw new BadRequestException('No file provided');

        const fileType = type === 'video' ? 'video' : 'file';
        const maxSize = fileType === 'video' ? 500 * MB : 20 * MB;

        if (file.size > maxSize) {
            throw new BadRequestException(
                `File too large. Max size for ${fileType} is ${fileType === 'video' ? '500MB' : '20MB'}`,
            );
        }

        return this.lessonsService.uploadFile(lessonId, file, fileType);
    }
}
