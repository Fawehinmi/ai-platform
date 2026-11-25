import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { hasAnyRole, UserRole } from '../users/roles';
import { AuthUser } from './auth-user';
import { ROLES_KEY } from './roles.decorator';

/** Allows the request if the user has any of the listed roles. Super admins always pass. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [context.getHandler(), context.getClass()]);
    if (!required || required.length === 0) return true;

    const { user } = context.switchToHttp().getRequest<{ user?: Partial<AuthUser> }>();
    const roles = user?.roles ?? (user?.role ? [user.role] : []);
    if (!hasAnyRole(roles, required)) {
      throw new ForbiddenException('You do not have permission for this resource.');
    }
    return true;
  }
}
