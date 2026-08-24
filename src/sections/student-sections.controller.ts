import { Controller, Get, HttpCode, HttpStatus, Param, UseGuards } from '@nestjs/common';
import { SectionsService } from './sections.service';
import { AuthGuard } from '../auth/auth.guard';

@UseGuards(AuthGuard)
@Controller('courses')
export class StudentSectionsController {
    constructor(private readonly sectionsService: SectionsService) {}

    @Get(':courseId/sections')
    @HttpCode(HttpStatus.OK)
    findByCourse(@Param('courseId') courseId: string) {
        return this.sectionsService.findByCourse(courseId);
    }
}
