import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { AuthRequest } from '../auth/auth-user';
import { AuthGuard } from '../auth/auth.guard';
import { LearnerGuard } from '../auth/learner.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { UserRole } from '../users/roles';
import { AwardCertificateDto, ListCertificatesQueryDto, ProgressionQueryDto, RevokeCertificateDto } from './certificates.dto';
import { CertificatesService } from './certificates.service';
import { CompletionService } from './completion.service';
import { ProgressionService } from './progression.service';

@UseGuards(AuthGuard, LearnerGuard)
@Controller('certificates')
export class LearnerCertificatesController {
  constructor(
    private readonly certificates: CertificatesService,
    private readonly completion: CompletionService,
  ) {}

  @Get('mine')
  mine(@Req() req: AuthRequest) {
    return this.certificates.mine(req.user.sub);
  }

  @Get('courses/:courseId/completion')
  checklist(@Req() req: AuthRequest, @Param('courseId') courseId: string) {
    return this.completion.checklist(req.user.sub, courseId);
  }

  @Post('courses/:courseId/claim')
  @HttpCode(HttpStatus.OK)
  claim(@Req() req: AuthRequest, @Param('courseId') courseId: string) {
    return this.completion.claim(req.user.sub, courseId);
  }
}

/** Anyone can check a certificate with its code */
@Controller('public/certificates')
export class PublicCertificatesController {
  constructor(private readonly certificates: CertificatesService) {}

  @Get(':code')
  verify(@Param('code') code: string) {
    return this.certificates.verify(code);
  }
}

@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.COORDINATOR)
@Controller('admin/certificates')
export class AdminCertificatesController {
  constructor(private readonly certificates: CertificatesService) {}

  @Get()
  list(@Query() query: ListCertificatesQueryDto) {
    return this.certificates.list(query);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  award(@Req() req: AuthRequest, @Body() dto: AwardCertificateDto) {
    return this.certificates.award(req.user, dto);
  }

  @Patch(':id/revoke')
  @Roles(UserRole.ADMIN)
  revoke(@Param('id') id: string, @Body() dto: RevokeCertificateDto) {
    return this.certificates.revoke(id, dto.reason);
  }
}

@UseGuards(AuthGuard, RolesGuard)
@Roles(UserRole.ADMIN, UserRole.COORDINATOR)
@Controller('admin/progression')
export class AdminProgressionController {
  constructor(private readonly progression: ProgressionService) {}

  @Get()
  list(@Req() req: AuthRequest, @Query() query: ProgressionQueryDto) {
    return this.progression.list(req.user, query);
  }

  @Post(':placeId/advance')
  @HttpCode(HttpStatus.OK)
  advance(@Req() req: AuthRequest, @Param('placeId') placeId: string) {
    return this.progression.advance(req.user, placeId);
  }

  @Post(':placeId/complete')
  @HttpCode(HttpStatus.OK)
  complete(@Req() req: AuthRequest, @Param('placeId') placeId: string) {
    return this.progression.complete(req.user, placeId);
  }
}
