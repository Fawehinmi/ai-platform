import { Body, Controller, Get, HttpCode, HttpStatus, Patch, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { UserRole } from '../users/roles';
import { UpdateSettingsDto } from './settings.dto';
import { SettingsService } from './settings.service';

/** GET /settings/public - contact details and branding for the website. No sign-in needed. */
@Controller('settings')
export class PublicSettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get('public')
  @HttpCode(HttpStatus.OK)
  getPublic() {
    return this.settingsService.getPublic();
  }
}

@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('admin/settings')
export class AdminSettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  get() {
    return this.settingsService.get();
  }

  @Patch()
  @HttpCode(HttpStatus.OK)
  update(@Body() dto: UpdateSettingsDto) {
    return this.settingsService.update(dto);
  }
}
