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
    Query,
    UseGuards,
    UploadedFile,
    UseInterceptors,
    BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { CoursesService } from './courses.service';
import { CreateCourseDto, UpdateCourseDto, ReorderCoursesDto } from './courses.dto';
import { AuthGuard } from 'src/auth/auth.guard';
import { RolesGuard } from 'src/auth/roles.guard';
import { Roles } from 'src/auth/roles.decorator';
import { UserRole } from 'src/users/users.schema';

@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('admin/courses')
export class CoursesController {
    constructor(private readonly coursesService: CoursesService) {}

    @Get()
    @HttpCode(HttpStatus.OK)
    findAll(@Query('levelId') levelId?: string) {
        return this.coursesService.findAll(levelId);
    }

    @Post()
    @HttpCode(HttpStatus.CREATED)
    create(@Body() dto: CreateCourseDto) {
        return this.coursesService.create(dto);
    }

    @Patch('reorder')
    @HttpCode(HttpStatus.OK)
    reorder(@Body() dto: ReorderCoursesDto) {
        return this.coursesService.reorder(dto.items);
    }

    @Get(':courseId')
    @HttpCode(HttpStatus.OK)
    findOne(@Param('courseId') courseId: string) {
        return this.coursesService.findOne(courseId);
    }

    @Patch(':courseId')
    @HttpCode(HttpStatus.OK)
    update(@Param('courseId') courseId: string, @Body() dto: UpdateCourseDto) {
        return this.coursesService.update(courseId, dto);
    }

    @Delete(':courseId')
    @HttpCode(HttpStatus.NO_CONTENT)
    remove(@Param('courseId') courseId: string) {
        return this.coursesService.remove(courseId);
    }

    @Patch(':courseId/publish')
    @HttpCode(HttpStatus.OK)
    togglePublish(@Param('courseId') courseId: string) {
        return this.coursesService.togglePublish(courseId);
    }

    @Post(':courseId/thumbnail')
    @HttpCode(HttpStatus.OK)
    @UseInterceptors(
        FileInterceptor('file', {
            storage: memoryStorage(),
            limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
        }),
    )
    async uploadThumbnail(
        @Param('courseId') courseId: string,
        @UploadedFile() file: Express.Multer.File,
    ) {
        if (!file) throw new BadRequestException('No file provided');
        
        // rudimentary check for image type
        if (!file.mimetype.startsWith('image/')) {
            throw new BadRequestException('File must be an image');
        }

        return this.coursesService.uploadThumbnail(courseId, file);
    }
}
