import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { IecAuthorityGuard } from './iec-authority.guard';

function contextFor(user: any): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

describe('IecAuthorityGuard', () => {
  const guard = new IecAuthorityGuard();

  it('rejects a missing authenticated principal', () => {
    expect(() => guard.canActivate(contextFor(undefined))).toThrow(ForbiddenException);
  });

  it('does not change the protected System Owner authority', () => {
    expect(guard.canActivate(contextFor({
      id: 'owner', isSystemOwner: true, userRoles: [{ role: { code: 'SUPER_ADMINISTRATOR' } }],
    }))).toBe(true);
  });

  it('rejects Super Administrator even if the role has other platform permissions', () => {
    expect(() => guard.canActivate(contextFor({
      id: 'super-admin', isSystemOwner: false,
      userRoles: [{ role: { code: 'SUPER_ADMINISTRATOR' } }],
    }))).toThrow(ForbiddenException);
  });

  it('rejects ordinary Administrator', () => {
    expect(() => guard.canActivate(contextFor({
      id: 'admin', isSystemOwner: false,
      userRoles: [{ role: { code: 'ADMINISTRATOR' } }],
    }))).toThrow(ForbiddenException);
  });

  it('allows ordinary authenticated principals to proceed to permission and Commissioner checks', () => {
    expect(guard.canActivate(contextFor({
      id: 'commissioner', isSystemOwner: false,
      userRoles: [{ role: { code: 'EXECUTIVE' } }],
    }))).toBe(true);
  });
});
