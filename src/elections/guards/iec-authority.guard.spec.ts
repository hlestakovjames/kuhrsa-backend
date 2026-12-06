import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { IecAuthorityGuard } from './iec-authority.guard';

function contextFor(user: any): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
    getHandler: () => 'handler',
    getClass: () => 'controller',
  } as unknown as ExecutionContext;
}

function guardFor(permission: string) {
  return new IecAuthorityGuard({
    getAllAndOverride: () => [permission],
  } as any);
}

describe('IecAuthorityGuard', () => {
  it('rejects a missing authenticated principal', () => {
    expect(() =>
      guardFor('elections.iec.commissioner').canActivate(contextFor(undefined)),
    ).toThrow(ForbiddenException);
  });

  it.each([
    ['ordinary Administrator', { isSystemOwner: false, userRoles: [{ role: { code: 'ADMINISTRATOR' } }] }],
    ['Super Administrator', { isSystemOwner: false, userRoles: [{ role: { code: 'SUPER_ADMINISTRATOR' } }] }],
    ['ordinary Executive', { isSystemOwner: false, userRoles: [{ role: { code: 'EXECUTIVE' } }] }],
  ])('does not infer IEC authority from %s status', (_label, user) => {
    expect(() =>
      guardFor('elections.iec.commissioner').canActivate(
        contextFor({ id: 'user-id', ...user }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('allows an Administrator who separately has approved Commissioner authority', () => {
    expect(
      guardFor('elections.iec.commissioner').canActivate(
        contextFor({
          id: 'administrator',
          isSystemOwner: false,
          userRoles: [
            { role: { code: 'ADMINISTRATOR' } },
            { role: { code: 'IEC_COMMISSIONER' } },
          ],
        }),
      ),
    ).toBe(true);
  });

  it('preserves the System Owner platform exception without synthesizing constitutional roles', () => {
    const owner = {
      id: 'owner',
      isSystemOwner: true,
      userRoles: [{ role: { code: 'SUPER_ADMINISTRATOR' } }],
    };

    expect(
      guardFor('elections.iec.approval.record').canActivate(contextFor(owner)),
    ).toBe(true);
    expect(
      guardFor('elections.iec.commissioner').canActivate(contextFor(owner)),
    ).toBe(true);
    expect(owner.userRoles.map((assignment) => assignment.role.code)).toEqual([
      'SUPER_ADMINISTRATOR',
    ]);
  });

  it('allows an Administrator only when separately assigned the IEC GA approval role', () => {
    expect(
      guardFor('elections.iec.approval.record').canActivate(
        contextFor({
          id: 'administrator',
          isSystemOwner: false,
          userRoles: [
            { role: { code: 'ADMINISTRATOR' } },
            { role: { code: 'GA_IEC_APPROVAL_AUTHORITY' } },
          ],
        }),
      ),
    ).toBe(true);
  });

  it('does not treat appointed-officer GA authority as IEC IEC approval authority', () => {
    expect(() =>
      guardFor('elections.iec.approval.record').canActivate(
        contextFor({
          id: 'owner',
          isSystemOwner: false,
          userRoles: [
            { role: { code: 'GENERAL_ASSEMBLY_DECISION_AUTHORITY' } },
          ],
        }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('does not treat GA decision authority as Commissioner appointment', () => {
    expect(() =>
      guardFor('elections.iec.commissioner').canActivate(
        contextFor({
          id: 'ga-recorder',
          isSystemOwner: false,
          userRoles: [{ role: { code: 'GENERAL_ASSEMBLY_DECISION_AUTHORITY' } }],
        }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('does not treat Commissioner appointment as GA decision authority', () => {
    expect(() =>
      guardFor('elections.iec.approval.record').canActivate(
        contextFor({
          id: 'commissioner',
          isSystemOwner: false,
          userRoles: [{ role: { code: 'IEC_COMMISSIONER' } }],
        }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('fails closed when a guarded route has no recognized constitutional permission', () => {
    expect(() =>
      guardFor('elections.elections.view').canActivate(
        contextFor({ id: 'user-id', isSystemOwner: false, userRoles: [] }),
      ),
    ).toThrow(ForbiddenException);
  });
});
