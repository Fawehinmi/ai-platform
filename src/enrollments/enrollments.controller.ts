import { BadRequestException, Body, Controller, Get, Headers, HttpCode, HttpStatus, Param, Post, Req, UseGuards } from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { AuthGuard } from '../auth/auth.guard';
import { LearnerGuard } from '../auth/learner.guard';
import { EnrollmentsService } from './enrollments.service';

@UseGuards(AuthGuard, LearnerGuard)
@Controller('enrollments')
export class EnrollmentsController {
  constructor(private readonly enrollmentsService: EnrollmentsService) {}

  /** Enroll in a free course */
  @Post(':courseId')
  @HttpCode(HttpStatus.CREATED)
  enroll(@Req() req: any, @Param('courseId') courseId: string) {
    return this.enrollmentsService.enroll(req.user.sub, courseId);
  }

  /** Start a Paystack checkout. The return address is built on the server. */
  @Post(':courseId/initialize')
  @HttpCode(HttpStatus.OK)
  initializePayment(@Req() req: any, @Param('courseId') courseId: string) {
    return this.enrollmentsService.initializePayment(req.user.sub, req.user.email, courseId);
  }

  /** Confirm a payment after Paystack redirects back */
  @Post(':courseId/verify')
  @HttpCode(HttpStatus.OK)
  verifyAndEnroll(@Req() req: any, @Param('courseId') courseId: string, @Body('reference') reference: string) {
    if (!reference) {
      throw new BadRequestException('Payment reference is required');
    }
    return this.enrollmentsService.verifyAndEnroll(req.user.sub, courseId, reference);
  }

  @Get()
  @HttpCode(HttpStatus.OK)
  findMyEnrollments(@Req() req: any) {
    return this.enrollmentsService.findMyEnrollments(req.user.sub);
  }

  @Get(':courseId')
  @HttpCode(HttpStatus.OK)
  findByCourse(@Req() req: any, @Param('courseId') courseId: string) {
    return this.enrollmentsService.findByCourse(req.user.sub, courseId);
  }

  @Post(':courseId/lessons/:lessonId/complete')
  @HttpCode(HttpStatus.OK)
  markLessonComplete(@Req() req: any, @Param('courseId') courseId: string, @Param('lessonId') lessonId: string) {
    return this.enrollmentsService.markLessonComplete(req.user.sub, courseId, lessonId);
  }
}

/** Paystack calls this directly. Set it in your Paystack dashboard as <backend-url>/webhook/paystack */
@Controller('webhook')
export class EnrollmentsWebhookController {
  constructor(private readonly enrollmentsService: EnrollmentsService) {}

  @Post('paystack')
  @HttpCode(HttpStatus.OK)
  handlePaystackWebhook(@Headers('x-paystack-signature') signature: string, @Req() req: RawBodyRequest<Request>) {
    if (!signature) {
      throw new BadRequestException('Missing signature');
    }
    return this.enrollmentsService.handlePaystackWebhook(signature, req);
  }
}
