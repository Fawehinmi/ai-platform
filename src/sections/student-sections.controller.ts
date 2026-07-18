import { Controller, Get, HttpCode, HttpStatus, Param, UseGuards } from '@nestjs/common';
import { SectionsService } from './sections.service';
import { AuthGuard } from '../auth/auth.guard';

@UseGuards(AuthGuard)
@Controller('courses/:courseId/sections')
export class StudentSectionsController {
    constructor(private readonly sectionsService: SectionsService) {}

    @Get()
    @HttpCode(HttpStatus.OK)
    findByCourse(@Param('courseId') courseId: string) {
        return this.sectionsService.findByCourse(courseId);
    }
}
