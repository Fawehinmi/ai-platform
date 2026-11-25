import { Controller, Get, HttpCode, HttpStatus, Param, Req, UseGuards } from '@nestjs/common';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { LessonsService } from './lessons.service';

@UseGuards(AuthGuard)
@Controller('sections')
export class StudentLessonsController {
  constructor(private readonly lessonsService: LessonsService) {}

  @Get(':sectionId/lessons')
  @HttpCode(HttpStatus.OK)
  findBySection(@Req() req: AuthRequest, @Param('sectionId') sectionId: string) {
    return this.lessonsService.findPublishedForLearner(sectionId, req.user.sub, req.user.roles);
  }
}

@UseGuards(AuthGuard)
@Controller('lessons')
export class StudentLessonDetailsController {
  constructor(private readonly lessonsService: LessonsService) {}

  @Get(':lessonId')
  @HttpCode(HttpStatus.OK)
  findOne(@Req() req: AuthRequest, @Param('lessonId') lessonId: string) {
    return this.lessonsService.findOneForLearner(lessonId, req.user.sub, req.user.roles);
  }

  /** The solution to a coding exercise, asked for separately */
  @Get(':lessonId/solution')
  @HttpCode(HttpStatus.OK)
  solution(@Req() req: AuthRequest, @Param('lessonId') lessonId: string) {
    return this.lessonsService.getSolution(lessonId, req.user.sub, req.user.roles);
  }
}
