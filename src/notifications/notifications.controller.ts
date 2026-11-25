import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { ListNotificationsQueryDto, UpdatePreferencesDto } from './notifications.dto';
import { NotificationsService } from './notifications.service';

@UseGuards(AuthGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@Req() req: AuthRequest, @Query() query: ListNotificationsQueryDto) {
    return this.notifications.list(req.user.sub, query.before, query.limit ?? 20);
  }

  /** Light enough to poll every minute */
  @Get('unread-count')
  async unreadCount(@Req() req: AuthRequest) {
    return { unreadCount: await this.notifications.unreadCount(req.user.sub) };
  }

  @Post('read-all')
  @HttpCode(HttpStatus.OK)
  markAllRead(@Req() req: AuthRequest) {
    return this.notifications.markAllRead(req.user.sub);
  }

  @Get('preferences')
  getPreferences(@Req() req: AuthRequest) {
    return this.notifications.getPreferences(req.user.sub);
  }

  @Put('preferences')
  updatePreferences(@Req() req: AuthRequest, @Body() dto: UpdatePreferencesDto) {
    return this.notifications.updatePreferences(req.user.sub, dto);
  }

  @Patch(':id/read')
  markRead(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.notifications.markRead(req.user.sub, id);
  }
}
