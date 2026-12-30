import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Req, UseGuards } from '@nestjs/common';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { LearnerGuard } from '../auth/learner.guard';
import { ProgrammeCheckoutService } from './programme-checkout.service';
import { ProgrammeEnrollmentsService } from './programme-enrollments.service';

export class VerifyPaymentDto {
  @IsString() @IsNotEmpty() @MaxLength(200)
  reference: string;
}

@UseGuards(AuthGuard, LearnerGuard)
@Controller('programme-enrollments')
export class ProgrammeCheckoutController {
  constructor(
    private readonly checkout: ProgrammeCheckoutService,
    private readonly enrollments: ProgrammeEnrollmentsService,
  ) {}

  /** The learner's programmes */
  @Get('mine')
  mine(@Req() req: AuthRequest) {
    return this.enrollments.findMine(req.user.sub);
  }

  @Post('self-paced/:programmeId')
  @HttpCode(HttpStatus.OK)
  startSelfPaced(@Req() req: AuthRequest, @Param('programmeId') programmeId: string) {
    return this.checkout.startSelfPaced(req.user, programmeId);
  }

  @Post('verify')
  @HttpCode(HttpStatus.OK)
  verify(@Req() req: AuthRequest, @Body() dto: VerifyPaymentDto) {
    return this.checkout.verify(req.user, dto.reference);
  }

  @Get(':enrollmentId')
  summary(@Req() req: AuthRequest, @Param('enrollmentId') enrollmentId: string) {
    return this.checkout.summary(req.user, enrollmentId);
  }

  @Post(':enrollmentId/pay')
  @HttpCode(HttpStatus.OK)
  payNext(@Req() req: AuthRequest, @Param('enrollmentId') enrollmentId: string) {
    return this.checkout.payNext(req.user, enrollmentId);
  }

  @Post(':enrollmentId/renew')
  @HttpCode(HttpStatus.OK)
  renew(@Req() req: AuthRequest, @Param('enrollmentId') enrollmentId: string) {
    return this.checkout.renew(req.user, enrollmentId);
  }
}
