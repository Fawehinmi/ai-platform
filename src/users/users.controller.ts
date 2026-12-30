import { Controller, Get, HttpCode, HttpStatus, Post, Req, UseGuards } from '@nestjs/common';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { LearnerGuard } from '../auth/learner.guard';
import { normalizeRoles, primaryRole } from './roles';
import { UsersService } from './users.service';

@UseGuards(AuthGuard)
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  /** GET /users/me - profile, referral code and streak. Also records today's visit. */
  @Get('me')
  @HttpCode(HttpStatus.OK)
  async getMe(@Req() req: AuthRequest) {
    const streakData = await this.usersService.recordDailyStreak(req.user.sub);
    const user = await this.usersService.findById(req.user.sub);
    if (!user) return null;
    const roles = normalizeRoles(user.roles, user.role);
    return {
      _id: user._id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone ?? '',
      role: primaryRole(roles),
      roles,
      studentId: user.studentId ?? null,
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
   * GET /users/me/access - current roles and status, without side effects.
   * The website checks this every few minutes to keep menus and access up to date.
   */
  @Get('me/access')
  @HttpCode(HttpStatus.OK)
  async getAccess(@Req() req: AuthRequest) {
    const user = await this.usersService.findById(req.user.sub);
    if (!user) return null;
    const roles = normalizeRoles(user.roles, user.role);
    return {
      roles,
      role: primaryRole(roles),
      isActive: user.isActive !== false,
      onboardingCompleted: Boolean(user.onboardingCompleted),
      firstName: user.firstName ?? '',
      lastName: user.lastName ?? '',
      studentId: user.studentId ?? null,
    };
  }

  /** POST /users/me/onboarding-complete */
  @Post('me/onboarding-complete')
  @UseGuards(LearnerGuard)
  @HttpCode(HttpStatus.OK)
  async completeOnboarding(@Req() req: AuthRequest) {
    await this.usersService.markOnboardingComplete(req.user.sub);
    return { onboardingCompleted: true };
  }

  @Get('streak')
  @UseGuards(LearnerGuard)
  @HttpCode(HttpStatus.OK)
  getStreak(@Req() req: AuthRequest) {
    return this.usersService.getDailyStreak(req.user.sub);
  }

  @Post('streak')
  @UseGuards(LearnerGuard)
  @HttpCode(HttpStatus.OK)
  recordStreak(@Req() req: AuthRequest) {
    return this.usersService.recordDailyStreak(req.user.sub);
  }
}
