import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { GaDecisionAuthorityGuard } from './ga-decision-authority.guard';

function contextFor(user: any): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as unknown as ExecutionContext;
}

describe('GaDecisionAuthorityGuard', () => {
  const guard = new GaDecisionAuthorityGuard();

  it('allows an explicitly assigned GA decision authority role', () => {
    expect(guard.canActivate(contextFor({
      isSystemOwner: false,
      userRoles: [{ role: { code: 'GENERAL_ASSEMBLY_DECISION_AUTHORITY' } }],
    }))).toBe(true);
  });

  it('does not grant GA authority to platform Administrators', () => {
    expect(() => guard.canActivate(contextFor({
      isSystemOwner: false,
      userRoles: [{ role: { code: 'ADMINISTRATOR' } }],
    }))).toThrow(ForbiddenException);
  });

  it('does not grant GA authority to Super Administrators', () => {
    expect(() => guard.canActivate(contextFor({
      isSystemOwner: false,
      userRoles: [{ role: { code: 'SUPER_ADMINISTRATOR' } }],
    }))).toThrow(ForbiddenException);
  });

  it('preserves the separate protected System Owner exception', () => {
    expect(guard.canActivate(contextFor({
      isSystemOwner: true,
      userRoles: [{ role: { code: 'SUPER_ADMINISTRATOR' } }],
    }))).toBe(true);
  });
});
