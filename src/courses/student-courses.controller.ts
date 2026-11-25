import { Controller, Get, HttpCode, HttpStatus, Param, Query, Req, UseGuards } from '@nestjs/common';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { CoursesService } from './courses.service';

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
  findOne(@Req() req: AuthRequest, @Param('courseId') courseId: string) {
    return this.coursesService.findForLearner(courseId, req.user.sub, req.user.roles);
  }
}
