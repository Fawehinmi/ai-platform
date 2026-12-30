import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { normalizeRoles, primaryRole, UserRole } from '../users/roles';
import { LearnerGuard } from './learner.guard';

const requestFrom = (roles: UserRole[]) =>
  ({ switchToHttp: () => ({ getRequest: () => ({ user: { roles } }) }) }) as unknown as ExecutionContext;

describe('Staff accounts are staff only', () => {
  it('drops the learner role when there is a staff role', () => {
    expect(normalizeRoles(['STUDENT', 'INSTRUCTOR'])).toEqual([UserRole.INSTRUCTOR]);
    expect(normalizeRoles(['STUDENT', 'ADMIN', 'SUPER_ADMIN'])).toEqual([UserRole.SUPER_ADMIN, UserRole.ADMIN]);
  });

  it('keeps learners as learners, and combined staff roles', () => {
    expect(normalizeRoles(['STUDENT'])).toEqual([UserRole.STUDENT]);
    expect(normalizeRoles([])).toEqual([UserRole.STUDENT]);
    expect(normalizeRoles(['INSTRUCTOR', 'COORDINATOR'])).toEqual([UserRole.COORDINATOR, UserRole.INSTRUCTOR]);
    expect(primaryRole(['STUDENT', 'COORDINATOR'])).toBe(UserRole.COORDINATOR);
  });

  it.each([UserRole.INSTRUCTOR, UserRole.COORDINATOR, UserRole.ADMIN, UserRole.SUPER_ADMIN])('keeps %s out of learner features', (role) => {
    expect(() => new LearnerGuard().canActivate(requestFrom([role]))).toThrow(ForbiddenException);
  });

  it('lets learners in', () => {
    expect(new LearnerGuard().canActivate(requestFrom([UserRole.STUDENT]))).toBe(true);
  });
});
