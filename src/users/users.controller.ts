import { Controller, Get, Post, HttpCode, HttpStatus, Req, UseGuards } from '@nestjs/common';
import { UsersService } from './users.service';
import { AuthGuard } from '../auth/auth.guard';

@UseGuards(AuthGuard)
@Controller('users')
export class UsersController {
    constructor(private readonly usersService: UsersService) {}

    /**
     * GET /users/me
     * Returns the authenticated user's profile including referralCode and streak stats.
     */
    @Get('me')
    @HttpCode(HttpStatus.OK)
    async getMe(@Req() req: any) {
        const streakData = await this.usersService.recordDailyStreak(req.user.sub);
        const user = await this.usersService.findById(req.user.sub);
        if (!user) {
            return null;
        }
        return {
            _id: user._id,
            email: user.email,
            firstName: user.firstName,
            lastName: user.lastName,
            role: user.role,
            referralCode: user.referralCode,
            streakCount: streakData.streakCount,
            longestStreak: streakData.longestStreak,
            lastStreakDate: streakData.lastStreakDate,
            streakHistory: streakData.streakHistory,
            onboardingCompleted: user.onboardingCompleted,
            isVerified: user.isVerified,
            createdAt: (user as any).createdAt,
        };
    }

    /**
     * GET /users/streak
     * Returns current streak information for the authenticated user.
     */
    @Get('streak')
    @HttpCode(HttpStatus.OK)
    async getStreak(@Req() req: any) {
        return this.usersService.getDailyStreak(req.user.sub);
    }

    /**
     * POST /users/streak
     * Records / updates daily login streak for the authenticated user.
     */
    @Post('streak')
    @HttpCode(HttpStatus.OK)
    async recordStreak(@Req() req: any) {
        return this.usersService.recordDailyStreak(req.user.sub);
    }
}
