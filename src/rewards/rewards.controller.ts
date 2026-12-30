import { Controller, Get, HttpCode, HttpStatus, Req, UseGuards } from '@nestjs/common';
import { RewardsService } from './rewards.service';
import { AuthGuard } from '../auth/auth.guard';
import { LearnerGuard } from '../auth/learner.guard';

@UseGuards(AuthGuard, LearnerGuard)
@Controller('rewards')
export class RewardsController {
    constructor(private readonly rewardsService: RewardsService) {}

    /**
     * GET /rewards/me
     * Returns reward summary for the authenticated user.
     */
    @Get('me')
    @HttpCode(HttpStatus.OK)
    getMyRewards(@Req() req: any) {
        return this.rewardsService.getRewardSummary(req.user.sub);
    }
}
