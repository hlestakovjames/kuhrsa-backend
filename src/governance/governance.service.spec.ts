import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { GovernanceService } from './governance.service';

describe('GovernanceService role assignment safeguards', () => {
  let service: GovernanceService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      role: {
        findMany: jest.fn(),
      },
    };
    service = new GovernanceService(prisma);
  });

  it('rejects direct attachment of administrative roles', async () => {
    prisma.role.findMany.mockResolvedValue([
      { id: 'admin-id', code: 'ADMINISTRATOR', rolePermissions: [] },
    ]);

    await expect(
      (service as any).validatePositionAssignmentRoles('org-id', ['admin-id']),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects custom roles carrying user or system administration permissions', async () => {
    prisma.role.findMany.mockResolvedValue([
      {
        id: 'custom-id',
        code: 'EXECUTIVE_FINANCE',
        rolePermissions: [
          { permission: { code: 'finance.payments.view' } },
          { permission: { code: 'users.roles.assign' } },
        ],
      },
    ]);

    await expect(
      (service as any).validatePositionAssignmentRoles('org-id', ['custom-id']),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('allows non-privileged executive roles', async () => {
    prisma.role.findMany.mockResolvedValue([
      {
        id: 'executive-id',
        code: 'EXECUTIVE',
        rolePermissions: [
          { permission: { code: 'governance.executive.view' } },
          { permission: { code: 'finance.payments.view' } },
        ],
      },
    ]);

    await expect(
      (service as any).validatePositionAssignmentRoles('org-id', ['executive-id']),
    ).resolves.toBeUndefined();
  });

  it('filters protected permissions and roles from governance-derived access summaries while retaining direct-role permissions', async () => {
    prisma.user = {
      findFirst: jest.fn().mockResolvedValue({
        id: 'user-id',
        firstName: 'Test',
        lastName: 'Member',
        email: 'member@example.test',
        member: {
          id: 'member-id',
          memberNumber: 'KUH-001',
          registrationNumber: 'REG-001',
          positionAssignments: [
            {
              id: 'assignment-id',
              status: 'ACTIVE',
              startsAt: new Date('2026-01-01T00:00:00.000Z'),
              endsAt: new Date('2027-01-01T00:00:00.000Z'),
              assignedAt: new Date('2026-01-01T00:00:00.000Z'),
              endedAt: null,
              revokedAt: null,
              notes: null,
              position: { id: 'position-id', code: 'TREASURER', name: 'Treasurer', description: null, status: 'ACTIVE', isExecutive: true },
              term: { id: 'term-id', code: 'TERM-1', name: 'Term 1', status: 'ACTIVE', startsAt: new Date('2026-01-01T00:00:00.000Z'), endsAt: new Date('2027-01-01T00:00:00.000Z') },
              roles: [
                {
                  role: {
                    id: 'custom-role-id',
                    code: 'CUSTOM_EXECUTIVE',
                    name: 'Custom Executive',
                    description: null,
                    rolePermissions: [
                      { permission: { code: 'finance.payments.view' } },
                      { permission: { code: 'users.roles.assign' } },
                      { permission: { code: 'system.settings.manage' } },
                      { permission: { code: 'governance.assignments.revoke' } },
                    ],
                  },
                },
                {
                  role: {
                    id: 'admin-role-id',
                    code: 'ADMINISTRATOR',
                    name: 'Administrator',
                    description: null,
                    rolePermissions: [
                      { permission: { code: 'users.roles.assign' } },
                    ],
                  },
                },
              ],
            },
          ],
        },
        userRoles: [
          {
            id: 'direct-admin-assignment',
            startsAt: new Date('2026-01-01T00:00:00.000Z'),
            endsAt: null,
            role: {
              id: 'direct-admin-role-id',
              code: 'ADMINISTRATOR',
              name: 'Administrator',
              isSystemRole: true,
              rolePermissions: [
                { permission: { code: 'users.roles.assign' } },
              ],
            },
          },
          {
            id: 'direct-custom-assignment',
            startsAt: new Date('2026-01-01T00:00:00.000Z'),
            endsAt: null,
            role: {
              id: 'direct-custom-role-id',
              code: 'CUSTOM_DIRECT',
              name: 'Custom Direct',
              isSystemRole: false,
              rolePermissions: [
                { permission: { code: 'membership.members.view' } },
                { permission: { code: 'users.users.suspend' } },
                { permission: { code: 'system.settings.manage' } },
                { permission: { code: 'governance.assignments.revoke' } },
              ],
            },
          },
        ],
      }),
    };

    const result = await service.findMyGovernance('user-id', 'org-id');

    expect(result.access.roles.map((role) => role.code)).toEqual([
      'ADMINISTRATOR',
      'CUSTOM_DIRECT',
      'CUSTOM_EXECUTIVE',
    ]);
    expect(result.access.permissions).toEqual([
      'finance.payments.view',
      'membership.members.view',
      'users.roles.assign',
    ]);
    expect(result.access.permissions).not.toContain('users.users.suspend');
    expect(result.access.permissions).not.toContain('system.settings.manage');
    expect(result.access.permissions).not.toContain('governance.assignments.revoke');
  });

  it('rejects role IDs outside the organization', async () => {
    prisma.role.findMany.mockResolvedValue([]);

    await expect(
      (service as any).validatePositionAssignmentRoles('org-id', ['foreign-id']),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});


describe('GovernanceService appointed-officer constitutional safeguards', () => {
  let service: GovernanceService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      appointmentNomination: { findFirst: jest.fn(), update: jest.fn() },
      position: { update: jest.fn() },
      positionAssignment: { findFirst: jest.fn(), update: jest.fn(), create: jest.fn() },
      auditLog: { create: jest.fn() },
      $transaction: jest.fn(async (callback: (tx: any) => Promise<unknown>) => callback(prisma)),
    };
    service = new GovernanceService(prisma);
  });

  it('records one GA resolution as both nominee approval and office establishment when explicitly declared', async () => {
    const position = {
      id: 'position-id',
      constitutionalBasis: 'GA_ESTABLISHMENT_REQUIRED',
      establishmentResolutionReference: null,
      establishmentResolutionDate: null,
    };
    prisma.appointmentNomination.findFirst.mockResolvedValue({
      id: 'nomination-id',
      organizationId: 'org-id',
      positionId: 'position-id',
      recommendedByUserId: 'executive-board-user',
      status: 'RECOMMENDED',
      position,
    });
    prisma.appointmentNomination.update.mockResolvedValue({
      id: 'nomination-id',
      status: 'GA_APPROVED',
      gaResolutionReference: 'GA-MIN-2026-01',
      gaResolutionDate: new Date('2026-12-01T00:00:00.000Z'),
    });
    prisma.position.update.mockResolvedValue({
      ...position,
      establishmentResolutionReference: 'GA-MIN-2026-01',
      establishmentResolutionDate: new Date('2026-12-01T00:00:00.000Z'),
    });

    await service.decideAppointmentNomination('nomination-id', 'org-id', 'ga-user', {
      approved: true,
      resolutionReference: 'GA-MIN-2026-01',
      resolutionDate: '2026-12-01T00:00:00.000Z',
      establishesOffice: true,
    } as any);

    expect(prisma.position.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'position-id' },
      data: expect.objectContaining({ establishmentResolutionReference: 'GA-MIN-2026-01' }),
    }));
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(2);
  });

  it('does not treat nominee approval alone as office establishment', async () => {
    prisma.appointmentNomination.findFirst.mockResolvedValue({
      id: 'nomination-id', positionId: 'position-id',
      recommendedByUserId: 'executive-board-user', status: 'RECOMMENDED',
      position: { id: 'position-id', constitutionalBasis: 'GA_ESTABLISHMENT_REQUIRED', establishmentResolutionReference: null, establishmentResolutionDate: null },
    });
    prisma.appointmentNomination.update.mockResolvedValue({ id: 'nomination-id', status: 'GA_APPROVED' });

    await service.decideAppointmentNomination('nomination-id', 'org-id', 'ga-user', {
      approved: true, establishesOffice: false,
      resolutionReference: 'GA-MIN-2026-02',
      resolutionDate: '2026-12-02T00:00:00.000Z',
    } as any);

    expect(prisma.position.update).not.toHaveBeenCalled();
  });

  it.each([
    { positionCode: 'LEGAL_REPRESENTATIVE_YEAR_1', yearOfStudy: 1 },
    { positionCode: 'LEGAL_REPRESENTATIVE_YEAR_2', yearOfStudy: 2 },
    { positionCode: 'LEGAL_REPRESENTATIVE_YEAR_3', yearOfStudy: 3 },
    { positionCode: 'LEGAL_REPRESENTATIVE_YEAR_4', yearOfStudy: 4 },
    { positionCode: 'ICT_MANAGER', yearOfStudy: 2 },
  ])('allows Admin to formalise confirmed operational office $positionCode after GA nominee approval without a separate office-establishment resolution', async ({ positionCode, yearOfStudy }) => {
    const termEnd = new Date(Date.now() + 60 * 60 * 60 * 1000);
    prisma.appointmentNomination.findFirst.mockResolvedValue({
      id: 'nomination-id', status: 'GA_APPROVED', gaResolutionReference: 'GA-MIN-2026-03',
      positionId: 'position-id', memberId: 'member-id', termId: 'term-id',
      startsAt: new Date(), endsAt: termEnd,
      competenceEvidenceReference: positionCode === 'ICT_MANAGER' ? 'ICT-COMP-01' : null,
      position: { id: 'position-id', code: positionCode, constitutionalBasis: 'NOT_EXPRESSLY_LISTED', establishmentResolutionReference: null, establishmentResolutionDate: null },
      member: { category: 'STUDENT', constitutionalCategory: 'ORDINARY', status: 'ACTIVE', goodStandingStatus: 'GOOD_STANDING', financialStatus: 'PAID', disciplinaryStatus: 'CLEAR', yearOfStudy },
      term: { status: 'ACTIVE', endsAt: termEnd },
    });
    prisma.positionAssignment.create.mockResolvedValue({ id: 'assignment-id', status: 'PENDING' });
    prisma.appointmentNomination.update.mockResolvedValue({ id: 'nomination-id', status: 'APPOINTED' });

    const result = await service.formalizeAppointment('nomination-id', 'org-id', 'admin-user', {
      appointmentLetterReference: 'APPT-01',
      constitutionalAuthorityReference: 'GA-MIN-2026-03',
    } as any);

    expect(prisma.positionAssignment.create).toHaveBeenCalled();
    expect(result.assignment.status).toBe('PENDING');
    expect(prisma.$transaction).toHaveBeenCalled();
  });

  it('rejects an oath recorded after the Executive Board term has ended', async () => {
    const endedAt = new Date('2026-01-01T00:00:00.000Z');
    prisma.appointmentNomination.findFirst.mockResolvedValue({
      id: 'nomination-id', status: 'APPOINTED', endsAt: endedAt,
      assignment: { id: 'assignment-id', startsAt: new Date('2026-01-01T00:00:00.000Z') },
      term: { status: 'ACTIVE', endsAt: endedAt },
    });

    await expect(service.recordAppointmentOath('nomination-id', 'org-id', 'admin-user', {
      oathEvidenceReference: 'OATH-01', declarationEvidenceReference: 'DECL-01',
    } as any)).rejects.toThrow(ConflictException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('sets the assignment effective start to the oath-completion timestamp', async () => {
    const termEnd = new Date(Date.now() + 60 * 60 * 1000);
    prisma.appointmentNomination.findFirst.mockResolvedValue({
      id: 'nomination-id', status: 'APPOINTED', organizationId: 'org-id',
      positionId: 'position-id', memberId: 'member-id', termId: 'term-id',
      startsAt: new Date('2026-01-01T00:00:00.000Z'), endsAt: termEnd,
      assignment: { id: 'assignment-id', startsAt: termEnd },
      term: { status: 'ACTIVE', endsAt: termEnd },
    });
    prisma.positionAssignment.findFirst.mockResolvedValue(null);
    prisma.positionAssignment.update.mockImplementation(async ({ data }: any) => ({ id: 'assignment-id', ...data }));
    prisma.appointmentNomination.update.mockImplementation(async ({ data }: any) => ({ id: 'nomination-id', ...data }));

    const result = await service.recordAppointmentOath('nomination-id', 'org-id', 'admin-user', {
      oathEvidenceReference: 'OATH-02', declarationEvidenceReference: 'DECL-02',
    } as any);

    expect(result.assignment.startsAt).toBeInstanceOf(Date);
    expect(result.nomination.startsAt).toEqual(result.assignment.startsAt);
    expect(result.assignment.startsAt.getTime()).toBeGreaterThan(Date.now() - 5000);
    expect(prisma.positionAssignment.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'assignment-id' },
      data: expect.objectContaining({ startsAt: expect.any(Date) }),
    }));
  });
});
