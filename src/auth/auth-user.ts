import { UserRole } from '../users/roles';

/** The signed-in user, as attached to the request by AuthGuard */
export interface AuthUser {
  sub: string;
  email: string;
  /** Highest role, kept for older code */
  role: UserRole;
  /** All roles, always read fresh from the database */
  roles: UserRole[];
  firstName?: string;
  lastName?: string;
  onboardingCompleted?: boolean;
}

export interface AuthRequest {
  user: AuthUser;
}
