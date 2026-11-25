import { Controller, Get, HttpCode, HttpStatus, Post, Req, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { UsersService } from './users.service';

@UseGuards(AuthGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  /** GET /users/me - the signed-in user's profile, referral code and streak */
  @Get('me')
  @HttpCode(HttpStatus.OK)
  async getMe(@Req() req: any) {
    const streakData = await this.usersService.recordDailyStreak(req.user.sub);
    const user = await this.usersService.findById(req.user.sub);
    if (!user) return null;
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

  /** POST /users/me/onboarding-complete - called when a learner finishes or skips onboarding */
  @Post('me/onboarding-complete')
  @HttpCode(HttpStatus.OK)
  async completeOnboarding(@Req() req: any) {
    await this.usersService.markOnboardingComplete(req.user.sub);
    return { onboardingCompleted: true };
  }

  @Get('streak')
  @HttpCode(HttpStatus.OK)
  getStreak(@Req() req: any) {
    return this.usersService.getDailyStreak(req.user.sub);
  }

  @Post('streak')
  @HttpCode(HttpStatus.OK)
  recordStreak(@Req() req: any) {
    return this.usersService.recordDailyStreak(req.user.sub);
  }
}
