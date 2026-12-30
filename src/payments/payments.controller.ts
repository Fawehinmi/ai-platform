import { Controller, Get, HttpCode, HttpStatus, Req, UseGuards } from '@nestjs/common';
import { PaymentsService } from './payments.service';
import { AuthGuard } from '../auth/auth.guard';
import { LearnerGuard } from '../auth/learner.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { UserRole } from '../users/users.schema';

@UseGuards(AuthGuard)
@Controller('payments')
export class PaymentsController {
    constructor(private readonly paymentsService: PaymentsService) {}

    @Get()
    @UseGuards(LearnerGuard)
    @HttpCode(HttpStatus.OK)
    getMyPayments(@Req() req: any) {
        return this.paymentsService.getMyPayments(req.user.sub);
    }

    @Get('all')
    @UseGuards(RolesGuard)
    @Roles(UserRole.ADMIN)
    @HttpCode(HttpStatus.OK)
    getAllPayments() {
        return this.paymentsService.getAllPayments();
    }
}
