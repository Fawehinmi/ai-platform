import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { AccountAccessService } from '../users/account-access.service';
import { primaryRole } from '../users/roles';
import { AuthUser } from './auth-user';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly accountAccess: AccountAccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const token = this.extractTokenFromHeader(request);
    if (!token) throw new UnauthorizedException();

    let payload: Partial<AuthUser>;
    try {
      payload = await this.jwtService.verifyAsync(token);
    } catch {
      throw new UnauthorizedException();
    }
    if (!payload.sub) throw new UnauthorizedException();

    // Roles and status come from the database, so changes apply within 30 seconds
    const account = await this.accountAccess.get(payload.sub);
    if (!account) throw new UnauthorizedException();
    if (!account.isActive) throw new UnauthorizedException('This account has been deactivated.');

    request.user = {
      ...payload,
      sub: payload.sub,
      email: payload.email ?? '',
      roles: account.roles,
      role: primaryRole(account.roles),
    };
    return true;
  }

  private extractTokenFromHeader(request: Request): string | undefined {
    const [type, token] = request.headers.authorization?.split(' ') ?? [];
    return type === 'Bearer' ? token : undefined;
  }
}
