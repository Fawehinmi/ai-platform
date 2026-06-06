
import { Body, Controller, Post, HttpCode, HttpStatus, Get, UseGuards } from '@nestjs/common';
import { AuthService } from './auth.service';
import { SignInDto, SignUpDto, VerifyOtpDto, ProviderAuthDto } from './auth.dto';
import { AuthGuard } from './auth.guard';
import { RolesGuard } from './roles.guard';
import { Roles } from './roles.decorator';
import { UserRole } from 'src/users/users.schema';

@Controller('auth')
export class AuthController {
    constructor(private readonly authService: AuthService) { }

    @HttpCode(HttpStatus.OK)
    @Post('login')
    signIn(@Body() signInDto: SignInDto) {
        return this.authService.signIn(signInDto);
    }

    @HttpCode(HttpStatus.CREATED)
    @Post('signup')
    signUp(@Body() signUpDto: SignUpDto) {
        return this.authService.signUp(signUpDto);
    }
    @HttpCode(HttpStatus.OK)
    @Post('verify-otp')
    verifyOtp(@Body() VerifyOtpDto: VerifyOtpDto) {
        return this.authService.verifyOtp(VerifyOtpDto);
    }

    @HttpCode(HttpStatus.OK)
    @Post('provider')
    providerAuth(@Body() providerAuthDto: ProviderAuthDto) {
        return this.authService.providerAuth(providerAuthDto);
    }

    @UseGuards(AuthGuard, RolesGuard)
    @Roles(UserRole.ADMIN, UserRole.INSTRUCTOR, UserRole.STUDENT)

    @HttpCode(HttpStatus.OK)
    @Get('profile')
    profile() {
        return "protected route";
    }
}
