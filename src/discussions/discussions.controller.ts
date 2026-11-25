import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import {
  AcceptAnswerDto,
  CreateThreadDto,
  ListThreadsQueryDto,
  ModerateReplyDto,
  ModerateThreadDto,
  ReplyDto,
  SpacesQueryDto,
  UpdateThreadDto,
} from './discussions.dto';
import { DiscussionsService } from './discussions.service';

@UseGuards(AuthGuard)
@Controller('discussions')
export class DiscussionsController {
  constructor(private readonly discussions: DiscussionsService) {}

  @Get('spaces')
  spaces(@Req() req: AuthRequest, @Query() query: SpacesQueryDto) {
    return this.discussions.spaces(req.user, query.courseId);
  }

  @Get('threads')
  listThreads(@Req() req: AuthRequest, @Query() query: ListThreadsQueryDto) {
    return this.discussions.listThreads(req.user, query);
  }

  @Post('threads')
  @HttpCode(HttpStatus.CREATED)
  createThread(@Req() req: AuthRequest, @Body() dto: CreateThreadDto) {
    return this.discussions.createThread(req.user, dto);
  }

  @Get('threads/:id')
  getThread(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.discussions.getThread(req.user, id);
  }

  @Patch('threads/:id')
  updateThread(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: UpdateThreadDto) {
    return this.discussions.updateThread(req.user, id, dto);
  }

  @Delete('threads/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteThread(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.discussions.deleteThread(req.user, id);
  }

  @Post('threads/:id/replies')
  @HttpCode(HttpStatus.CREATED)
  reply(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: ReplyDto) {
    return this.discussions.reply(req.user, id, dto.body);
  }

  @Post('threads/:id/accept')
  @HttpCode(HttpStatus.OK)
  accept(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: AcceptAnswerDto) {
    return this.discussions.acceptAnswer(req.user, id, dto.replyId);
  }

  @Patch('threads/:id/moderate')
  moderateThread(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: ModerateThreadDto) {
    return this.discussions.moderateThread(req.user, id, dto);
  }

  @Patch('replies/:id')
  updateReply(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: ReplyDto) {
    return this.discussions.updateReply(req.user, id, dto.body);
  }

  @Delete('replies/:id')
  deleteReply(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.discussions.deleteReply(req.user, id);
  }

  @Post('replies/:id/helpful')
  @HttpCode(HttpStatus.OK)
  helpful(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.discussions.toggleHelpful(req.user, id);
  }

  @Patch('replies/:id/moderate')
  moderateReply(@Req() req: AuthRequest, @Param('id') id: string, @Body() dto: ModerateReplyDto) {
    return this.discussions.moderateReply(req.user, id, dto);
  }
}
