import { Controller, Get, HttpCode, HttpStatus, Param, UseGuards } from '@nestjs/common';
import { LessonsService } from './lessons.service';
import { AuthGuard } from '../auth/auth.guard';

@UseGuards(AuthGuard)
@Controller('sections')
export class StudentLessonsController {
    constructor(private readonly lessonsService: LessonsService) {}

    @Get(':sectionId/lessons')
    @HttpCode(HttpStatus.OK)
    findBySection(@Param('sectionId') sectionId: string) {
        return this.lessonsService.findBySection(sectionId);
    }
}

@UseGuards(AuthGuard)
@Controller('lessons')
export class StudentLessonDetailsController {
    constructor(private readonly lessonsService: LessonsService) {}

    @Get(':lessonId')
    @HttpCode(HttpStatus.OK)
    findOne(@Param('lessonId') lessonId: string) {
        return this.lessonsService.findOne(lessonId);
    }
}
