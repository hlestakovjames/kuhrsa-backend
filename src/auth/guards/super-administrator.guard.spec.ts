import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { SuperAdministratorGuard } from './super-administrator.guard';

describe('SuperAdministratorGuard', () => {
  const context = (user: any) => ({
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  }) as ExecutionContext;

  it('allows a user with an explicit Super Administrator role', () => {
    const guard = new SuperAdministratorGuard();
    expect(guard.canActivate(context({
      id: 'super-admin',
      isSystemOwner: false,
      userRoles: [{ role: { code: 'SUPER_ADMINISTRATOR' } }],
    }))).toBe(true);
  });

  it('does not allow System Owner identity alone to bypass the explicit role requirement', () => {
    const guard = new SuperAdministratorGuard();
    expect(() => guard.canActivate(context({
      id: 'owner',
      isSystemOwner: true,
      userRoles: [{ role: { code: 'ADMINISTRATOR' } }],
    }))).toThrow(ForbiddenException);
  });

  it('rejects ordinary Administrators', () => {
    const guard = new SuperAdministratorGuard();
    expect(() => guard.canActivate(context({
      id: 'admin',
      isSystemOwner: false,
      userRoles: [{ role: { code: 'ADMINISTRATOR' } }],
    }))).toThrow(ForbiddenException);
  });
});
