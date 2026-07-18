import { Controller, Get, HttpCode, HttpStatus, Param, Query, UseGuards } from '@nestjs/common';
import { CoursesService } from './courses.service';
import { AuthGuard } from '../auth/auth.guard';

@UseGuards(AuthGuard)
@Controller('courses')
export class StudentCoursesController {
    constructor(private readonly coursesService: CoursesService) {}

    @Get()
    @HttpCode(HttpStatus.OK)
    findPublished(@Query('levelId') levelId?: string) {
        return this.coursesService.findPublished(levelId);
    }

    @Get(':courseId')
    @HttpCode(HttpStatus.OK)
    findOnePublished(@Param('courseId') courseId: string) {
        return this.coursesService.findOnePublished(courseId);
    }
}
