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
  const prisma = { member: { findFirst: jest.fn() } };
  const guard = new GaDecisionAuthorityGuard(prisma as any);

  beforeEach(() => {
    prisma.member.findFirst.mockReset();
    prisma.member.findFirst.mockResolvedValue({ id: 'member-1' });
  });

  it('allows an explicitly assigned active GA member', async () => {
    await expect(guard.canActivate(contextFor({
      id: 'user-1', organizationId: 'org-1', isSystemOwner: false,
      userRoles: [{ role: { code: 'GENERAL_ASSEMBLY_DECISION_AUTHORITY' } }],
    }))).resolves.toBe(true);
    expect(prisma.member.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        organizationId: 'org-1',
        userId: 'user-1',
        status: 'ACTIVE',
      }),
    }));
  });

  it('does not grant GA authority to platform Administrators', async () => {
    await expect(guard.canActivate(contextFor({
      id: 'admin-1', organizationId: 'org-1', isSystemOwner: false,
      userRoles: [{ role: { code: 'ADMINISTRATOR' } }],
    }))).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.member.findFirst).not.toHaveBeenCalled();
  });

  it('does not grant GA authority to Super Administrators', async () => {
    await expect(guard.canActivate(contextFor({
      id: 'super-1', organizationId: 'org-1', isSystemOwner: false,
      userRoles: [{ role: { code: 'SUPER_ADMINISTRATOR' } }],
    }))).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.member.findFirst).not.toHaveBeenCalled();
  });

  it('preserves the separate protected System Owner exception', async () => {
    await expect(guard.canActivate(contextFor({
      id: 'owner-1', organizationId: 'org-1', isSystemOwner: true,
      userRoles: [{ role: { code: 'SUPER_ADMINISTRATOR' } }],
    }))).resolves.toBe(true);
    expect(prisma.member.findFirst).not.toHaveBeenCalled();
  });

  it('denies an assigned GA decision-maker whose active membership has expired', async () => {
    prisma.member.findFirst.mockResolvedValue(null);
    await expect(guard.canActivate(contextFor({
      id: 'user-1', organizationId: 'org-1', isSystemOwner: false,
      userRoles: [{ role: { code: 'GENERAL_ASSEMBLY_DECISION_AUTHORITY' } }],
    }))).rejects.toBeInstanceOf(ForbiddenException);
  });
});
