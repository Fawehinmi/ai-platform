import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ProviderAuthDto, SignInDto, SignUpDto, VerifyOtpDto } from './auth.dto';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { EmailThrottlerGuard } from './email-throttler.guard';
import { InternalSecretGuard } from './internal-secret.guard';

const ONE_MINUTE = 60_000;

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  /** Emails a sign-in code. At most 3 requests a minute per email. */
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @UseGuards(EmailThrottlerGuard)
  @Throttle({ default: { limit: 3, ttl: ONE_MINUTE } })
  signIn(@Body() dto: SignInDto) {
    return this.authService.signIn(dto);
  }

  /** Starts sign-up and emails a code. At most 3 requests a minute per email. */
  @Post('signup')
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(EmailThrottlerGuard)
  @Throttle({ default: { limit: 3, ttl: ONE_MINUTE } })
  signUp(@Body() dto: SignUpDto) {
    return this.authService.signUp(dto);
  }

  /** Checks a code. Each code also locks after 5 wrong attempts. */
  @Post('verify-otp')
  @HttpCode(HttpStatus.OK)
  @UseGuards(EmailThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: ONE_MINUTE } })
  verifyOtp(@Body() dto: VerifyOtpDto) {
    return this.authService.verifyOtp(dto);
  }

  /** Google and GitHub sign-in. Only callable by the Next.js server. */
  @Post('provider')
  @HttpCode(HttpStatus.OK)
  @UseGuards(InternalSecretGuard)
  providerAuth(@Body() dto: ProviderAuthDto) {
    return this.authService.providerAuth(dto);
  }

  @Get('profile')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthGuard)
  profile(@Req() req: { user: { sub: string; email: string; role: string } }) {
    return { id: req.user.sub, email: req.user.email, role: req.user.role };
  }
}
