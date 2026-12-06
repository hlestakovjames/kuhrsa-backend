import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { IecCommissionerGuard } from './iec-commissioner.guard';

function contextFor(user: any): ExecutionContext {
  return {
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as unknown as ExecutionContext;
}

describe('IecCommissionerGuard', () => {
  const prisma = { member: { findFirst: jest.fn() } };
  const guard = new IecCommissionerGuard(prisma as any);

  beforeEach(() => prisma.member.findFirst.mockReset());

  it('requires the automatically assigned IEC Commissioner role', async () => {
    await expect(guard.canActivate(contextFor({
      id: 'user-1', organizationId: 'org-1', isSystemOwner: false, userRoles: [],
    }))).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.member.findFirst).not.toHaveBeenCalled();
  });

  it('does not treat the protected System Owner as a Commissioner', async () => {
    await expect(guard.canActivate(contextFor({
      id: 'owner-1', organizationId: 'org-1', isSystemOwner: true,
      userRoles: [{ role: { code: 'SUPER_ADMINISTRATOR' } }],
    }))).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.member.findFirst).not.toHaveBeenCalled();
  });

  it('allows only an active verified member with an approved appointment in an active IEC', async () => {
    prisma.member.findFirst.mockResolvedValue({ id: 'member-1' });
    await expect(guard.canActivate(contextFor({
      id: 'user-1', organizationId: 'org-1', isSystemOwner: false,
      userRoles: [{ role: { code: 'IEC_COMMISSIONER' } }],
    }))).resolves.toBe(true);
    expect(prisma.member.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        organizationId: 'org-1',
        userId: 'user-1',
        status: 'ACTIVE',
      }),
    }));
  });

  it('denies Commissioner role holders whose active member or commission relationship is no longer valid', async () => {
    prisma.member.findFirst.mockResolvedValue(null);
    await expect(guard.canActivate(contextFor({
      id: 'user-1', organizationId: 'org-1', isSystemOwner: false,
      userRoles: [{ role: { code: 'IEC_COMMISSIONER' } }],
    }))).rejects.toBeInstanceOf(ForbiddenException);
  });
});
