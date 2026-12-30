export enum UserRole {
  STUDENT = 'STUDENT',
  INSTRUCTOR = 'INSTRUCTOR',
  COORDINATOR = 'COORDINATOR',
  ADMIN = 'ADMIN',
  SUPER_ADMIN = 'SUPER_ADMIN',
}

/** Roles that work in the staff area */
export const STAFF_ROLES: readonly UserRole[] = [UserRole.INSTRUCTOR, UserRole.COORDINATOR, UserRole.ADMIN, UserRole.SUPER_ADMIN];

/** Roles only a super admin can give or take away */
export const PRIVILEGED_ROLES: readonly UserRole[] = [UserRole.ADMIN, UserRole.SUPER_ADMIN];

export const ROLE_LABELS: Record<UserRole, string> = {
  [UserRole.STUDENT]: 'Learner',
  [UserRole.INSTRUCTOR]: 'Instructor',
  [UserRole.COORDINATOR]: 'Programme coordinator',
  [UserRole.ADMIN]: 'Administrator',
  [UserRole.SUPER_ADMIN]: 'Super admin',
};

const RANK: Record<UserRole, number> = {
  [UserRole.STUDENT]: 1,
  [UserRole.INSTRUCTOR]: 2,
  [UserRole.COORDINATOR]: 3,
  [UserRole.ADMIN]: 4,
  [UserRole.SUPER_ADMIN]: 5,
};

const VALID_ROLES = new Set<string>(Object.values(UserRole));

/** True for anyone who works in the staff area */
export function isStaff(roles?: readonly string[] | null): boolean {
  return STAFF_ROLES.some((role) => roles?.includes(role));
}

/** Database filter for learners. Older accounts may still store a staff role next to STUDENT; those are staff. */
export const LEARNER_FILTER = { $eq: UserRole.STUDENT, $nin: STAFF_ROLES };

/**
 * Valid, unique roles, highest first. Falls back to the old single role, then to STUDENT.
 * A staff account is never a learner too, so STUDENT is dropped when there is a staff role.
 */
export function normalizeRoles(roles?: readonly string[] | null, fallback?: string | null): UserRole[] {
  const unique = Array.from(new Set((roles ?? []).filter((role): role is UserRole => VALID_ROLES.has(role))));
  if (unique.length > 0) {
    const kept = isStaff(unique) ? unique.filter((role) => role !== UserRole.STUDENT) : unique;
    return kept.sort((a, b) => RANK[b] - RANK[a]);
  }
  if (fallback && VALID_ROLES.has(fallback)) return [fallback as UserRole];
  return [UserRole.STUDENT];
}

/** The highest role a person has */
export function primaryRole(roles: readonly string[]): UserRole {
  return normalizeRoles(roles)[0];
}

/** True if the person has any of the wanted roles. A super admin counts as having every role. */
export function hasAnyRole(roles: readonly string[] | undefined, wanted: readonly UserRole[]): boolean {
  if (!roles) return false;
  if (roles.includes(UserRole.SUPER_ADMIN)) return true;
  return wanted.some((role) => roles.includes(role));
}
