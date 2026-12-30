import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { LearnerGuard } from '../auth/learner.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { UserRole } from '../users/roles';
import { CheckInDto, CreateSessionDto, ListSessionsQueryDto, OpenCheckInDto, SaveAttendanceDto, UpdateSessionDto } from './class-sessions.dto';
import { ClassSessionsService } from './class-sessions.service';
import { UserThrottlerGuard } from './user-throttler.guard';

/** Staff: schedule classes and take attendance */
@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR)
@Controller('admin/class-sessions')
export class AdminClassSessionsController {
  constructor(private readonly sessions: ClassSessionsService) {}

  @Get()
  list(@Req() req: AuthRequest, @Query() query: ListSessionsQueryDto) {
    return this.sessions.list(req.user, query);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@Req() req: AuthRequest, @Body() dto: CreateSessionDto) {
    return this.sessions.create(req.user, dto);
  }

  /** Attendance rates for a whole cohort. Declared before :id so "cohorts" isn't read as an id. */
  @Get('cohorts')
  cohorts(@Req() req: AuthRequest) {
    return this.sessions.listCohorts(req.user);
  }

  @Get('cohorts/:cohortId/attendance')
  cohortAttendance(@Req() req: AuthRequest, @Param('cohortId') cohortId: string) {
    return this.sessions.cohortAttendance(req.user, cohortId);
  }

  @Get(':id')
  detail(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.sessions.detail(req.user, id);
  }

  @Patch(':id')
  update(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: UpdateSessionDto) {
    return this.sessions.update(req.user, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.sessions.remove(req.user, id);
  }

  @Put(':id/attendance')
  saveAttendance(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: SaveAttendanceDto) {
    return this.sessions.saveAttendance(req.user, id, dto);
  }

  @Post(':id/check-in-code')
  @HttpCode(HttpStatus.OK)
  openCheckIn(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: OpenCheckInDto) {
    return this.sessions.openCheckIn(req.user, id, dto.minutes ?? 15);
  }

  @Delete(':id/check-in-code')
  closeCheckIn(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.sessions.closeCheckIn(req.user, id);
  }
}

/** Learners: their schedule, check-in and attendance */
@UseGuards(AuthGuard, LearnerGuard)
@Controller('class-sessions')
export class LearnerClassSessionsController {
  constructor(private readonly sessions: ClassSessionsService) {}

  @Get('mine')
  mySchedule(@Req() req: AuthRequest, @Query() query: ListSessionsQueryDto) {
    return this.sessions.mySchedule(req.user.sub, query);
  }

  @Get('mine/attendance')
  myAttendance(@Req() req: AuthRequest) {
    return this.sessions.myAttendance(req.user.sub);
  }

  /** At most 5 tries a minute per learner */
  @Post(':id/check-in')
  @HttpCode(HttpStatus.OK)
  @UseGuards(UserThrottlerGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  checkIn(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: CheckInDto) {
    return this.sessions.checkIn(req.user.sub, id, dto.code);
  }
}
