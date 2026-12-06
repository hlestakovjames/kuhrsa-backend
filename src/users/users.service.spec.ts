import { ForbiddenException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let service: UsersService;
  let prisma: any;

  const memberRole = {
    id: 'member-role-id',
    name: 'Member',
    code: 'MEMBER',
  };

  const createdUser = {
    id: 'created-user-id',
    organizationId: 'organization-id',
    firstName: 'Test',
    lastName: 'Member',
    phone: null,
    email: 'test.member@example.com',
    status: 'ACTIVE',
    isSystemOwner: false,
    lastLoginAt: null,
    createdAt: new Date('2026-11-05T10:00:00.000Z'),
    updatedAt: new Date('2026-11-05T10:00:00.000Z'),
    organization: null,
    member: null,
    userRoles: [
      {
        role: memberRole,
      },
    ],
  };

  beforeEach(async () => {
    const tx = {
      user: {
        create: jest.fn().mockResolvedValue(createdUser),
      },
      userRole: {
        create: jest.fn().mockResolvedValue({}),
      },
      auditLog: {
        create: jest.fn().mockResolvedValue({}),
      },
    };

    prisma = {
      user: {
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn().mockResolvedValue(createdUser),
      },
      role: {
        findUnique: jest.fn().mockResolvedValue(memberRole),
      },
      $transaction: jest.fn((work) => work(tx)),
      tx,
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UsersService,
        {
          provide: PrismaService,
          useValue: prisma,
        },
      ],
    }).compile();

    service = module.get<UsersService>(UsersService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('filters administrative permissions from governance-derived roles', () => {
    const user = {
      id: 'user-id',
      userRoles: [],
      member: {
        positionAssignments: [
          {
            id: 'assignment-id',
            startsAt: new Date('2026-01-01T00:00:00.000Z'),
            endsAt: new Date('2027-01-01T00:00:00.000Z'),
            roles: [
              {
                assignedAt: new Date('2026-01-01T00:00:00.000Z'),
                assignedBy: 'actor-id',
                role: {
                  id: 'executive-role-id',
                  code: 'EXECUTIVE',
                  name: 'Executive',
                  rolePermissions: [
                    { permission: { code: 'governance.executive.view' } },
                    { permission: { code: 'finance.payments.view' } },
                    { permission: { code: 'users.roles.assign' } },
                    { permission: { code: 'system.settings.manage' } },
                    { permission: { code: 'governance.assignments.revoke' } },
                    { permission: { code: 'elections.iec.setup' } },
                    { permission: { code: 'elections.iec.approval.record' } },
                    { permission: { code: 'elections.iec.commissioner' } },
                    { permission: { code: 'elections.voters.roll.freeze' } },
                    { permission: { code: 'elections.candidates.review' } },
                  ],
                },
              },
              {
                assignedAt: new Date('2026-01-01T00:00:00.000Z'),
                assignedBy: 'actor-id',
                role: {
                  id: 'admin-role-id',
                  code: 'ADMINISTRATOR',
                  name: 'Administrator',
                  rolePermissions: [
                    { permission: { code: 'membership.members.view' } },
                  ],
                },
              },
              {
                assignedAt: new Date('2026-01-01T00:00:00.000Z'),
                assignedBy: 'actor-id',
                role: {
                  id: 'ga-iec-role-id',
                  code: 'GA_IEC_APPROVAL_AUTHORITY',
                  name: 'GA IEC Approval Authority',
                  isSystemRole: true,
                  rolePermissions: [
                    { permission: { code: 'elections.iec.approval.record' } },
                    { permission: { code: 'elections.elections.view' } },
                  ],
                },
              },
            ],
          },
        ],
      },
    };

    const result = (service as any).withEffectiveRoles(user);

    expect(result.userRoles).toHaveLength(1);
    expect(result.userRoles[0].role.code).toBe('EXECUTIVE');
    expect(
      result.userRoles[0].role.rolePermissions.map(
        (item: any) => item.permission.code,
      ),
    ).toEqual([
      'governance.executive.view',
      'finance.payments.view',
    ]);
  });

  it('filters protected permissions from directly assigned custom roles but preserves system roles', () => {
    const user = {
      id: 'user-id',
      userRoles: [
        {
          id: 'custom-assignment-id',
          role: {
            id: 'custom-role-id',
            code: 'CUSTOM_FINANCE',
            isSystemRole: false,
            rolePermissions: [
              { permission: { code: 'finance.payments.view' } },
              { permission: { code: 'users.roles.assign' } },
              { permission: { code: 'system.settings.manage' } },
              { permission: { code: 'governance.assignments.revoke' } },
                    { permission: { code: 'elections.iec.setup' } },
                    { permission: { code: 'elections.iec.approval.record' } },
                    { permission: { code: 'elections.iec.commissioner' } },
                    { permission: { code: 'elections.voters.roll.freeze' } },
                    { permission: { code: 'elections.candidates.review' } },
            ],
          },
        },
        {
          id: 'system-assignment-id',
          role: {
            id: 'administrator-role-id',
            code: 'ADMINISTRATOR',
            isSystemRole: true,
            rolePermissions: [
              { permission: { code: 'users.roles.assign' } },
              { permission: { code: 'system.settings.manage' } },
            ],
          },
        },
      ],
      member: {
        positionAssignments: [],
      },
    };

    const result = (service as any).withEffectiveRoles(user);

    expect(result.userRoles[0].role.rolePermissions.map(
      (item: any) => item.permission.code,
    )).toEqual(['finance.payments.view']);
    expect(result.userRoles[1].role.rolePermissions.map(
      (item: any) => item.permission.code,
    )).toEqual([
      'users.roles.assign',
      'system.settings.manage',
    ]);
  });

  it('excludes malformed reserved custom roles and persistent synthetic Commissioner assignments', () => {
    const user = {
      id: 'user-id',
      userRoles: [
        {
          id: 'custom-admin-assignment',
          role: {
            id: 'custom-admin-role',
            code: 'ADMINISTRATOR',
            isSystemRole: false,
            rolePermissions: [
              { permission: { code: 'users.roles.assign' } },
            ],
          },
        },
        {
          id: 'seeded-admin-assignment',
          role: {
            id: 'seeded-admin-role',
            code: 'ADMINISTRATOR',
            isSystemRole: true,
            rolePermissions: [
              { permission: { code: 'users.roles.assign' } },
            ],
          },
        },
        {
          id: 'custom-member-assignment',
          role: {
            id: 'custom-member-role',
            code: 'MEMBER',
            isSystemRole: false,
            rolePermissions: [],
          },
        },
        {
          id: 'custom-ga-iec-assignment',
          role: {
            id: 'custom-ga-iec-role',
            code: 'GA_IEC_APPROVAL_AUTHORITY',
            isSystemRole: false,
            rolePermissions: [
              { permission: { code: 'elections.iec.approval.record' } },
            ],
          },
        },
        {
          id: 'persisted-commissioner-assignment',
          role: {
            id: 'seeded-commissioner-role',
            code: 'IEC_COMMISSIONER',
            isSystemRole: true,
            rolePermissions: [
              { permission: { code: 'elections.iec.commissioner' } },
            ],
          },
        },
      ],
      member: { positionAssignments: [] },
    };

    const result = (service as any).withEffectiveRoles(user);

    expect(result.userRoles).toHaveLength(1);
    expect(result.userRoles[0].id).toBe('seeded-admin-assignment');
    expect(result.userRoles[0].role.isSystemRole).toBe(true);
  });

  it('always assigns the baseline MEMBER role during user creation', async () => {
    const result = await service.create(
      'organization-id',
      'actor-user-id',
      {
        firstName: 'Test',
        lastName: 'Member',
        email: ' Test.Member@Example.com ',
        password: 'StrongPassword123',
        // Simulate a legacy or untyped caller attempting to select a
        // privileged role. The service must ignore this at runtime.
        roleId: 'super-administrator-role-id',
      } as any,
    );

    expect(prisma.role.findUnique).toHaveBeenCalledWith({
      where: {
        organizationId_code: {
          organizationId: 'organization-id',
          code: 'MEMBER',
        },
      },
    });

    expect(prisma.tx.userRole.create).toHaveBeenCalledWith({
      data: {
        userId: 'created-user-id',
        roleId: 'member-role-id',
        assignedBy: 'actor-user-id',
      },
    });

    expect(prisma.tx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          entityType: 'User',
          entityId: 'created-user-id',
          newValue: expect.objectContaining({
            role: {
              id: 'member-role-id',
              name: 'Member',
              code: 'MEMBER',
            },
          }),
        }),
      }),
    );

    expect(result.roles).toEqual([
      {
        id: 'member-role-id',
        name: 'Member',
        code: 'MEMBER',
      },
    ]);
  });

  it('derives operational IEC permissions only from an approved Commissioner linked to an active member account', () => {
    const approvedAt = new Date('2026-12-01T09:00:00.000Z');
    const user = {
      id: 'commissioner-user',
      organizationId: 'org-1',
      status: 'ACTIVE',
      userRoles: [],
      member: {
        id: 'commissioner-member',
        organizationId: 'org-1',
        userId: 'commissioner-user',
        status: 'ACTIVE',
        activationStatus: 'COMPLETED',
        positionAssignments: [],
        commissionerNominations: [
          {
            id: 'approved-nomination',
            organizationId: 'org-1',
            memberId: 'commissioner-member',
            status: 'APPROVED',
            updatedAt: approvedAt,
            commission: {
              id: 'active-commission',
              status: 'ACTIVE',
              approvedAt,
            },
          },
        ],
      },
    };

    const result = (service as any).withEffectiveRoles(user);
    const commissionerRole = result.userRoles.find(
      (assignment: any) => assignment.role.code === 'IEC_COMMISSIONER',
    );

    expect(commissionerRole).toBeDefined();
    expect(
      commissionerRole.role.rolePermissions.map(
        (item: any) => item.permission.code,
      ).sort(),
    ).toEqual([
      'elections.candidates.review',
      'elections.iec.close',
      'elections.iec.commissioner',
      'elections.voters.roll.freeze',
    ]);
  });

  it.each([
    ['a proposed Commissioner', 'PROPOSED', 'ACTIVE', 'ACTIVE', 'COMPLETED', 'commissioner-user'],
    ['an unlinked Commissioner', 'APPROVED', 'ACTIVE', 'ACTIVE', 'COMPLETED', null],
    ['a suspended member', 'APPROVED', 'ACTIVE', 'SUSPENDED', 'COMPLETED', 'commissioner-user'],
    ['an unverified member account', 'APPROVED', 'ACTIVE', 'ACTIVE', 'PENDING', 'commissioner-user'],
    ['a removed appointment', 'REMOVED', 'ACTIVE', 'ACTIVE', 'COMPLETED', 'commissioner-user'],
    ['a closed Commission', 'APPROVED', 'CLOSED', 'ACTIVE', 'COMPLETED', 'commissioner-user'],
  ])('does not derive IEC permissions for %s', (_label, nominationStatus, commissionStatus, memberStatus, activationStatus, memberUserId) => {
    const user = {
      id: 'commissioner-user',
      organizationId: 'org-1',
      status: 'ACTIVE',
      userRoles: [],
      member: {
        id: 'commissioner-member',
        userId: memberUserId,
        status: memberStatus,
        activationStatus,
        positionAssignments: [],
        commissionerNominations: [
          {
            id: 'nomination',
            organizationId: 'org-1',
            memberId: 'commissioner-member',
            status: nominationStatus,
            updatedAt: new Date('2026-12-01T09:00:00.000Z'),
            commission: {
              id: 'commission',
              status: commissionStatus,
              approvedAt: new Date('2026-12-01T09:00:00.000Z'),
            },
          },
        ],
      },
    };

    const result = (service as any).withEffectiveRoles(user);

    expect(
      result.userRoles.some(
        (assignment: any) => assignment.role.code === 'IEC_COMMISSIONER',
      ),
    ).toBe(false);
  });

  it('does not derive Commissioner authority across organization boundaries', () => {
    const approvedAt = new Date('2026-12-01T09:00:00.000Z');
    const user = {
      id: 'commissioner-user',
      organizationId: 'org-1',
      status: 'ACTIVE',
      userRoles: [],
      member: {
        id: 'commissioner-member',
        organizationId: 'org-2',
        userId: 'commissioner-user',
        status: 'ACTIVE',
        activationStatus: 'COMPLETED',
        positionAssignments: [],
        commissionerNominations: [
          {
            id: 'cross-organization-nomination',
            organizationId: 'org-2',
            memberId: 'commissioner-member',
            status: 'APPROVED',
            updatedAt: approvedAt,
            commission: {
              id: 'other-organization-commission',
              status: 'ACTIVE',
              approvedAt,
            },
          },
        ],
      },
    };

    const result = (service as any).withEffectiveRoles(user);

    expect(
      result.userRoles.some(
        (assignment: any) => assignment.role.code === 'IEC_COMMISSIONER',
      ),
    ).toBe(false);
  });

  it('retains only IEC closure permission while a Commission is pending closure', () => {
    const approvedAt = new Date('2026-12-01T09:00:00.000Z');
    const user = {
      id: 'commissioner-user',
      organizationId: 'org-1',
      status: 'ACTIVE',
      userRoles: [],
      member: {
        id: 'commissioner-member',
        organizationId: 'org-1',
        userId: 'commissioner-user',
        status: 'ACTIVE',
        activationStatus: 'COMPLETED',
        positionAssignments: [],
        commissionerNominations: [
          {
            id: 'approved-nomination',
            organizationId: 'org-1',
            memberId: 'commissioner-member',
            status: 'APPROVED',
            updatedAt: approvedAt,
            commission: {
              id: 'commission-pending-closure',
              status: 'CLOSURE_PENDING',
              approvedAt,
            },
          },
        ],
      },
    };

    const result = (service as any).withEffectiveRoles(user);
    const commissionerRole = result.userRoles.find(
      (assignment: any) => assignment.role.code === 'IEC_COMMISSIONER',
    );

    expect(
      commissionerRole.role.rolePermissions.map(
        (item: any) => item.permission.code,
      ),
    ).toEqual(['elections.iec.close']);
  });
});


describe('UsersService privileged account update policy', () => {
  const organizationId = 'organization-id';
  const actorUserId = 'actor-user-id';
  const targetUserId = 'target-user-id';

  let service: UsersService;
  let prisma: any;
  let tx: any;

  const targetUser = {
    id: targetUserId,
    organizationId,
    firstName: 'Target',
    lastName: 'Administrator',
    phone: null,
    email: 'target@example.com',
    status: 'ACTIVE',
    isSystemOwner: false,
    userRoles: [],
  };

  const actorWithoutSystemPermission = {
    id: actorUserId,
    organizationId,
    status: 'ACTIVE',
    isSystemOwner: false,
    userRoles: [{ role: { rolePermissions: [] } }],
  };

  beforeEach(() => {
    tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: organizationId }]),
      user: {
        findFirst: jest.fn(),
        findUnique: jest.fn().mockResolvedValue(null),
        update: jest.fn().mockResolvedValue({
          ...targetUser,
          status: 'SUSPENDED',
        }),
      },
      auditLog: {
        create: jest.fn().mockResolvedValue({ id: 'audit-id' }),
      },
    };

    prisma = {
      $transaction: jest.fn(async (work: (transaction: any) => unknown) =>
        work(tx),
      ),
      user: {
        findFirst: jest.fn().mockResolvedValue({
          ...targetUser,
          status: 'SUSPENDED',
          userRoles: [],
        }),
      },
    };

    service = new UsersService(prisma);
  });

  it.each([
    ['SUPER_ADMINISTRATOR', 'system.super_administrators.manage'],
    ['ADMINISTRATOR', 'system.administrators.manage'],
  ])(
    'requires %s-specific permission before changing a privileged account status',
    async (roleCode, requiredPermission) => {
      tx.user.findFirst
        .mockResolvedValueOnce({
          ...targetUser,
          userRoles: [{ role: { code: roleCode } }],
        })
        .mockResolvedValueOnce(actorWithoutSystemPermission);

      await expect(
        service.update(targetUserId, organizationId, actorUserId, {
          status: 'SUSPENDED',
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);

      expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
      expect(tx.user.findFirst).toHaveBeenCalledTimes(2);
      expect(
        tx.user.findFirst.mock.calls[1][0].select.userRoles.select.role.select
          .rolePermissions.where.permission.code,
      ).toBe(requiredPermission);
      expect(tx.user.update).not.toHaveBeenCalled();
      expect(tx.auditLog.create).not.toHaveBeenCalled();
    },
  );

  it('allows the matching dedicated permission to change a Super Administrator status', async () => {
    tx.user.findFirst
      .mockResolvedValueOnce({
        ...targetUser,
        userRoles: [{ role: { code: 'SUPER_ADMINISTRATOR' } }],
      })
      .mockResolvedValueOnce({
        id: actorUserId,
        organizationId,
        status: 'ACTIVE',
        isSystemOwner: false,
        userRoles: [{ role: { rolePermissions: [{ id: 'permission-id' }] } }],
      });

    await expect(
      service.update(targetUserId, organizationId, actorUserId, {
        status: 'SUSPENDED',
      }),
    ).resolves.toMatchObject({ status: 'SUSPENDED' });

    expect(tx.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: targetUserId },
        data: { status: 'SUSPENDED' },
      }),
    );
    expect(tx.auditLog.create).toHaveBeenCalledTimes(1);
  });

  it('keeps ordinary member status updates on the existing users.users.update path', async () => {
    tx.user.findFirst.mockResolvedValueOnce({
      ...targetUser,
      userRoles: [{ role: { code: 'MEMBER' } }],
    });

    await expect(
      service.update(targetUserId, organizationId, actorUserId, {
        status: 'SUSPENDED',
      }),
    ).resolves.toMatchObject({ status: 'SUSPENDED' });

    expect(tx.user.findFirst).toHaveBeenCalledTimes(1);
    expect(tx.user.update).toHaveBeenCalledTimes(1);
  });
});
