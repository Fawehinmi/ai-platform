import { Body, Controller, HttpCode, HttpStatus, Post, Req, UseGuards } from '@nestjs/common';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { UserRole } from '../users/roles';
import { SignUploadDto, UploadsService } from './uploads.service';

@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.COORDINATOR, UserRole.INSTRUCTOR)
@Controller('admin/uploads')
export class UploadsController {
  constructor(private readonly uploads: UploadsService) {}

  /** POST /admin/uploads/sign - permission to upload one file straight to Cloudinary */
  @Post('sign')
  @HttpCode(HttpStatus.OK)
  sign(@Req() req: AuthRequest, @Body() dto: SignUploadDto) {
    return this.uploads.sign(req.user, dto);
  }
}
