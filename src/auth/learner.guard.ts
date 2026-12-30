import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { isStaff } from '../users/roles';
import { AuthUser } from './auth-user';

/** Keeps staff accounts out of learner features. Use it after AuthGuard, which loads the roles. */
@Injectable()
export class LearnerGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const { user } = context.switchToHttp().getRequest<{ user?: Partial<AuthUser> }>();
    if (isStaff(user?.roles)) {
      throw new ForbiddenException("Staff accounts can't use learner features. Sign in with a learner account.");
    }
    return true;
  }
}
