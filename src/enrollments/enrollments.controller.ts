import { BadRequestException, Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Req, UseGuards, Headers, RawBodyRequest } from '@nestjs/common';
import { EnrollmentsService } from './enrollments.service';
import { AuthGuard } from '../auth/auth.guard';

@UseGuards(AuthGuard)
@Controller('enrollments')
export class EnrollmentsController {
    constructor(private readonly enrollmentsService: EnrollmentsService) {}

    @Post(':courseId')
    @HttpCode(HttpStatus.CREATED)
    enroll(@Req() req: any, @Param('courseId') courseId: string) {
        return this.enrollmentsService.enroll(req.user.sub, courseId);
    }

    @Post(':courseId/initialize')
    @HttpCode(HttpStatus.OK)
    initializePayment(
        @Req() req: any, 
        @Param('courseId') courseId: string, 
        @Body('callbackUrl') callbackUrl: string
    ) {
        if (!callbackUrl) {
            throw new BadRequestException('callbackUrl is required');
        }
        return this.enrollmentsService.initializePayment(req.user.sub, req.user.email, courseId, callbackUrl);
    }

    @Post(':courseId/verify')
    @HttpCode(HttpStatus.OK)
    verifyAndEnroll(
        @Req() req: any, 
        @Param('courseId') courseId: string, 
        @Body('reference') reference: string
    ) {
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
    markLessonComplete(
        @Req() req: any,
        @Param('courseId') courseId: string,
        @Param('lessonId') lessonId: string,
    ) {
        return this.enrollmentsService.markLessonComplete(req.user.sub, courseId, lessonId);
    }
}

@Controller('webhook')
export class EnrollmentsWebhookController {
    constructor(private readonly enrollmentsService: EnrollmentsService) {}

    @Post('paystack')
    @HttpCode(HttpStatus.OK)
    handlePaystackWebhook(
        @Headers('x-paystack-signature') signature: string,
        @Req() req: any,
    ) {
        if (!signature) {
            throw new BadRequestException('Missing signature');
        }
        return this.enrollmentsService.handlePaystackWebhook(signature, req);
    }
}
