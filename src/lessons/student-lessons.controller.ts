import { Controller, Get, HttpCode, HttpStatus, Param, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { LessonsService } from './lessons.service';

@UseGuards(AuthGuard)
@Controller('sections')
export class StudentLessonsController {
  constructor(private readonly lessonsService: LessonsService) {}

  @Get(':sectionId/lessons')
  @HttpCode(HttpStatus.OK)
  findBySection(@Req() req: any, @Param('sectionId') sectionId: string) {
    return this.lessonsService.findPublishedForLearner(sectionId, req.user.sub, req.user.role);
  }
}

@UseGuards(AuthGuard)
@Controller('lessons')
export class StudentLessonDetailsController {
  constructor(private readonly lessonsService: LessonsService) {}

  @Get(':lessonId')
  @HttpCode(HttpStatus.OK)
  findOne(@Req() req: any, @Param('lessonId') lessonId: string) {
    return this.lessonsService.findOneForLearner(lessonId, req.user.sub, req.user.role);
  }
}
