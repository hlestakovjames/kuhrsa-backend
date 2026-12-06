import { ConflictException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { Test, TestingModule } from '@nestjs/testing';
import {
  MemberActivationStatus,
  MemberSource,
  MemberStatus,
  UserStatus,
} from '../../generated/prisma/client';
import { MembersService } from './members.service';
import { MemberNumberService } from './member-number.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

jest.mock('bcrypt', () => ({
  compare: jest.fn(),
  hash: jest.fn(),
}));

describe('MembersService', () => {
  let service: MembersService;
  let prisma: {
    member: { findFirst: jest.Mock; findMany: jest.Mock; count: jest.Mock };
    user: { findUnique: jest.Mock };
    memberActivation: { findMany: jest.Mock; findUnique: jest.Mock };
    $transaction: jest.Mock;
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    prisma = {
      member: {
        findFirst: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
      },
      user: {
        findUnique: jest.fn(),
      },
      memberActivation: {
        findMany: jest.fn(),
        findUnique: jest.fn(),
      },
      $transaction: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MembersService,
        { provide: PrismaService, useValue: prisma },
        { provide: MemberNumberService, useValue: {} },
        {
          provide: NotificationsService,
          useValue: {
            sendMemberWelcome: jest.fn(),
            notifyMemberAccountActivated: jest.fn().mockResolvedValue(undefined),
          },
        },
      ],
    }).compile();

    service = module.get<MembersService>(MembersService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('does not allow administrative approval to bypass registration activation requirements', async () => {
    prisma.member.findFirst.mockResolvedValue({
      id: 'member-1',
      organizationId: 'organization-1',
      memberNumber: 'KUHRSA-STD-0001',
      status: MemberStatus.PENDING,
      source: MemberSource.REGISTRATION,
      activationStatus: MemberActivationStatus.PENDING,
      user: {
        id: 'user-1',
        status: UserStatus.INACTIVE,
        isSystemOwner: false,
      },
    });

    await expect(
      service.approve('member-1', 'organization-1', 'admin-1'),
    ).rejects.toThrow(ConflictException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('does not allow direct activation of an unverified registration', async () => {
    prisma.member.findFirst.mockResolvedValue({
      id: 'member-2',
      organizationId: 'organization-1',
      memberNumber: 'KUHRSA-STD-0002',
      status: MemberStatus.PENDING,
      source: MemberSource.REGISTRATION,
      activationStatus: MemberActivationStatus.PENDING,
      user: {
        id: 'user-2',
        status: UserStatus.INACTIVE,
        isSystemOwner: false,
      },
    });

    await expect(
      service.activate('member-2', 'organization-1', 'admin-1'),
    ).rejects.toThrow(ConflictException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('does not allow manual-entry membership approval before account activation', async () => {
    prisma.member.findFirst.mockResolvedValue({
      id: 'member-manual-pending',
      organizationId: 'organization-1',
      memberNumber: 'KUHRSA-STD-0010',
      status: MemberStatus.PENDING,
      source: MemberSource.MANUAL_ENTRY,
      activationStatus: MemberActivationStatus.PENDING,
      user: {
        id: 'user-manual-pending',
        status: UserStatus.INACTIVE,
        isSystemOwner: false,
      },
    });

    await expect(
      service.approve('member-manual-pending', 'organization-1', 'admin-1'),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'MANUAL_ENTRY_ACCOUNT_ACTIVATION_REQUIRED',
      }),
    });

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('allows manual-entry membership approval after account activation is complete', async () => {
    const approvedMember = {
      id: 'member-manual-ready',
      organizationId: 'organization-1',
      category: 'STUDENT',
      constitutionalCategory: 'ORDINARY',
      goodStandingStatus: 'GOOD_STANDING',
      financialStatus: 'NOT_ASSESSED',
      disciplinaryStatus: 'NONE',
      memberNumber: 'KUHRSA-STD-0011',
      status: MemberStatus.ACTIVE,
      source: MemberSource.MANUAL_ENTRY,
      activationStatus: MemberActivationStatus.COMPLETED,
      createdAt: new Date(),
      updatedAt: new Date(),
      organization: null,
      user: {
        id: 'user-manual-ready',
        firstName: 'Manual',
        middleName: null,
        lastName: 'Member',
        email: 'manual-ready@example.test',
        status: UserStatus.ACTIVE,
        isSystemOwner: false,
      },
    };
    prisma.member.findFirst.mockResolvedValue({
      ...approvedMember,
      status: MemberStatus.PENDING,
    });
    const tx = {
      member: { update: jest.fn().mockResolvedValue(approvedMember) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    prisma.$transaction.mockImplementation((callback) => callback(tx));

    const result = await service.approve(
      'member-manual-ready',
      'organization-1',
      'admin-1',
    );

    expect(tx.member.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'member-manual-ready' },
        data: { status: 'ACTIVE' },
      }),
    );
    expect(tx.auditLog.create).toHaveBeenCalled();
    expect(result.status).toBe(MemberStatus.ACTIVE);
  });

  it('still allows a registration to be suspended before activation', async () => {
    prisma.member.findFirst.mockResolvedValue({
      id: 'member-3',
      organizationId: 'organization-1',
      memberNumber: 'KUHRSA-STD-0003',
      category: 'STUDENT',
      status: MemberStatus.PENDING,
      source: MemberSource.REGISTRATION,
      activationStatus: MemberActivationStatus.PENDING,
      user: { id: 'user-3', status: UserStatus.INACTIVE, isSystemOwner: false },
    });

    const updatedMember = {
      id: 'member-3',
      organizationId: 'organization-1',
      category: 'STUDENT',
      constitutionalCategory: 'ORDINARY',
      goodStandingStatus: 'GOOD_STANDING',
      financialStatus: 'NOT_ASSESSED',
      disciplinaryStatus: 'NONE',
      memberNumber: 'KUHRSA-STD-0003',
      status: 'SUSPENDED',
      source: MemberSource.REGISTRATION,
      activationStatus: MemberActivationStatus.PENDING,
      createdAt: new Date(),
      updatedAt: new Date(),
      organization: null,
      user: {
        id: 'user-3',
        firstName: 'Test',
        middleName: null,
        lastName: 'Member',
        email: 'test@example.com',
        status: UserStatus.INACTIVE,
        isSystemOwner: false,
      },
    };

    const tx = {
      member: { update: jest.fn().mockResolvedValue(updatedMember) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    prisma.$transaction.mockImplementation((callback) => callback(tx));

    await service.suspend('member-3', 'organization-1', 'admin-1');

    expect(tx.member.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'member-3' },
        data: { status: 'SUSPENDED' },
      }),
    );
    expect(tx.auditLog.create).toHaveBeenCalled();
  });
  it('does not allow public registration records to use the legacy activation-token endpoint', async () => {
    (bcrypt.compare as jest.Mock).mockResolvedValue(true);

    prisma.memberActivation.findMany.mockResolvedValue([
      {
        id: 'activation-1',
        tokenHash: 'stored-hash',
        member: {
          id: 'member-registration-1',
          organizationId: 'organization-1',
          memberNumber: 'KUHRSA-STD-0004',
          source: MemberSource.REGISTRATION,
          activationStatus: MemberActivationStatus.PENDING,
          user: {
            id: 'user-registration-1',
            status: UserStatus.INACTIVE,
          },
        },
      },
    ]);

    await expect(
      service.activateByToken('legacy-token', 'StrongPassword123!'),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'ACTIVATION_NOT_AVAILABLE',
      }),
    });

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('does not allow administrative activation when registration activation is complete but the user is inactive', async () => {
    prisma.member.findFirst.mockResolvedValue({
      id: 'member-4',
      organizationId: 'organization-1',
      memberNumber: 'KUHRSA-STD-0004',
      status: MemberStatus.PENDING,
      source: MemberSource.REGISTRATION,
      activationStatus: MemberActivationStatus.COMPLETED,
      user: {
        id: 'user-4',
        status: UserStatus.INACTIVE,
        isSystemOwner: false,
      },
    });

    await expect(
      service.activate('member-4', 'organization-1', 'admin-1'),
    ).rejects.toThrow(ConflictException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('does not allow administrative activation when the user is active but registration activation is incomplete', async () => {
    prisma.member.findFirst.mockResolvedValue({
      id: 'member-5',
      organizationId: 'organization-1',
      memberNumber: 'KUHRSA-STD-0005',
      status: MemberStatus.PENDING,
      source: MemberSource.REGISTRATION,
      activationStatus: MemberActivationStatus.PENDING,
      user: {
        id: 'user-5',
        status: UserStatus.ACTIVE,
        isSystemOwner: false,
      },
    });

    await expect(
      service.approve('member-5', 'organization-1', 'admin-1'),
    ).rejects.toThrow(ConflictException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('preserves the manual-entry activation flow and consumes its token', async () => {
    (bcrypt.compare as jest.Mock).mockResolvedValue(true);
    (bcrypt.hash as jest.Mock).mockResolvedValue('new-password-hash');

    const member = {
      id: 'member-manual-1',
      organizationId: 'organization-1',
      memberNumber: 'KUHRSA-STD-0099',
      category: 'STUDENT',
      constitutionalCategory: 'ORDINARY',
      goodStandingStatus: 'GOOD_STANDING',
      financialStatus: 'NOT_ASSESSED',
      disciplinaryStatus: 'NONE',
      status: MemberStatus.PENDING,
      source: MemberSource.MANUAL_ENTRY,
      activationStatus: MemberActivationStatus.PENDING,
      user: {
        id: 'user-manual-1',
        status: UserStatus.INACTIVE,
        firstName: 'Manual',
        lastName: 'Member',
        email: 'manual@example.test',
      },
      organization: null,
    };
    const activatedMember = {
      ...member,
      activationStatus: MemberActivationStatus.COMPLETED,
      user: {
        ...member.user,
        status: UserStatus.ACTIVE,
      },
    };
    const tx = {
      user: { update: jest.fn().mockResolvedValue(activatedMember.user) },
      member: { update: jest.fn().mockResolvedValue(activatedMember) },
      memberActivation: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };

    prisma.memberActivation.findMany.mockResolvedValue([
      {
        id: 'activation-manual-1',
        tokenHash: 'stored-hash',
        member,
      },
    ]);
    prisma.$transaction.mockImplementation((callback) => callback(tx));

    const result = await service.activateByToken(
      'manual-entry-token',
      'StrongPassword123!',
    );

    expect(tx.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'user-manual-1' },
        data: {
          passwordHash: 'new-password-hash',
          status: UserStatus.ACTIVE,
        },
      }),
    );
    expect(tx.member.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'member-manual-1' },
        data: { activationStatus: MemberActivationStatus.COMPLETED },
      }),
    );
    expect(tx.memberActivation.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'activation-manual-1',
          usedAt: null,
          revokedAt: null,
        }),
        data: expect.objectContaining({ usedAt: expect.any(Date) }),
      }),
    );
    expect(tx.auditLog.create).toHaveBeenCalled();
    expect(result.message).toBe('Membership activation completed successfully.');

  });


  it.each([
    ['empty', ''],
    ['whitespace-only', '   '],
    ['malformed', 'not-an-email'],
    ['null', null],
  ])('rejects a %s email update before writing to the database', async (_label, email) => {
    prisma.member.findFirst.mockResolvedValue({
      id: 'member-email-guard',
      organizationId: 'organization-1',
      email: 'member@example.test',
      status: MemberStatus.ACTIVE,
      source: MemberSource.MANUAL_ENTRY,
      activationStatus: MemberActivationStatus.COMPLETED,
      user: {
        id: 'user-email-guard',
        email: 'member@example.test',
        status: UserStatus.ACTIVE,
        isSystemOwner: false,
      },
    });

    await expect(
      service.update(
        'member-email-guard',
        'organization-1',
        'admin-1',
        { email } as any,
      ),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'MEMBER_EMAIL_REQUIRED',
      }),
    });

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('does not allow ordinary member editing to change a linked account email', async () => {
    prisma.member.findFirst.mockResolvedValue({
      id: 'member-email-change',
      organizationId: 'organization-1',
      email: 'member@example.test',
      status: MemberStatus.ACTIVE,
      source: MemberSource.MANUAL_ENTRY,
      activationStatus: MemberActivationStatus.COMPLETED,
      user: {
        id: 'user-email-change',
        email: 'member@example.test',
        status: UserStatus.ACTIVE,
        isSystemOwner: false,
      },
    });

    await expect(
      service.update(
        'member-email-change',
        'organization-1',
        'admin-1',
        { email: 'new-address@example.test' },
      ),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'MEMBER_EMAIL_CHANGE_REQUIRES_ACCOUNT_FLOW',
      }),
    });

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });


  it('rejects assigning an email already used by another member record', async () => {
    prisma.member.findFirst
      .mockResolvedValueOnce({
        id: 'member-email-edit',
        organizationId: 'organization-1',
        email: 'old@example.test',
        userId: null,
        status: MemberStatus.INACTIVE,
        source: MemberSource.MANUAL_ENTRY,
        activationStatus: MemberActivationStatus.COMPLETED,
        user: null,
      })
      .mockResolvedValueOnce({ id: 'member-email-owner' });

    await expect(
      service.update(
        'member-email-edit',
        'organization-1',
        'admin-1',
        { email: 'claimed@example.test' },
      ),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'MEMBER_EMAIL_IN_USE',
      }),
    });

    expect(prisma.user.findUnique).not.toHaveBeenCalled();
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects assigning an email already used by another account', async () => {
    prisma.member.findFirst
      .mockResolvedValueOnce({
        id: 'member-email-edit',
        organizationId: 'organization-1',
        email: 'old@example.test',
        userId: null,
        status: MemberStatus.INACTIVE,
        source: MemberSource.MANUAL_ENTRY,
        activationStatus: MemberActivationStatus.COMPLETED,
        user: null,
      })
      .mockResolvedValueOnce(null);
    prisma.user.findUnique.mockResolvedValue({ id: 'another-user' });

    await expect(
      service.update(
        'member-email-edit',
        'organization-1',
        'admin-1',
        { email: 'claimed@example.test' },
      ),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: 'MEMBER_EMAIL_IN_USE',
      }),
    });

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });


  it('revokes an active activation credential, expires its status and audits the action', async () => {
    const expiresAt = new Date(Date.now() + 60_000);
    const now = new Date();
    prisma.member.findFirst.mockResolvedValue({
      id: 'member-revoke-1',
      organizationId: 'organization-1',
      memberNumber: 'KUHRSA-STD-0100',
      source: MemberSource.MANUAL_ENTRY,
      activationStatus: MemberActivationStatus.PENDING,
      user: { id: 'user-revoke-1', status: UserStatus.INACTIVE },
    });
    prisma.memberActivation.findUnique.mockResolvedValue({
      id: 'activation-revoke-1',
      memberId: 'member-revoke-1',
      expiresAt,
      usedAt: null,
      revokedAt: null,
    });
    const tx = {
      memberActivation: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      member: { update: jest.fn().mockResolvedValue({}) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    prisma.$transaction.mockImplementation((callback) => callback(tx));

    const result = await service.revokeActivation(
      'member-revoke-1',
      'organization-1',
      'admin-1',
    );

    expect(tx.memberActivation.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'activation-revoke-1',
          usedAt: null,
          revokedAt: null,
        }),
        data: { revokedAt: expect.any(Date) },
      }),
    );
    expect(tx.member.update).toHaveBeenCalledWith({
      where: { id: 'member-revoke-1' },
      data: { activationStatus: MemberActivationStatus.EXPIRED },
    });
    expect(tx.auditLog.create).toHaveBeenCalled();
    expect(result.activationRevoked).toBe(true);
    expect(result.revokedAt).toBeInstanceOf(Date);
    expect(now).toBeInstanceOf(Date);
  });

  it('does not revoke an activation that is already revoked or expired', async () => {
    prisma.member.findFirst.mockResolvedValue({
      id: 'member-revoke-2',
      organizationId: 'organization-1',
      memberNumber: 'KUHRSA-STD-0101',
      source: MemberSource.MANUAL_ENTRY,
      activationStatus: MemberActivationStatus.EXPIRED,
      user: { id: 'user-revoke-2', status: UserStatus.INACTIVE },
    });
    prisma.memberActivation.findUnique.mockResolvedValue({
      id: 'activation-revoke-2',
      memberId: 'member-revoke-2',
      expiresAt: new Date(Date.now() + 60_000),
      usedAt: null,
      revokedAt: new Date(),
    });

    await expect(
      service.revokeActivation('member-revoke-2', 'organization-1', 'admin-1'),
    ).rejects.toThrow(ConflictException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('returns organization-scoped counts for bulk activation actions', async () => {
    prisma.member.count
      .mockResolvedValueOnce(3)
      .mockResolvedValueOnce(5);

    await expect(
      service.getBulkActivationSummary('organization-1'),
    ).resolves.toEqual({
      pendingRevocation: 3,
      eligibleForResend: 5,
    });

    expect(prisma.member.count).toHaveBeenCalledTimes(2);
    expect(prisma.member.count).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: expect.objectContaining({
          organizationId: 'organization-1',
          activationStatus: MemberActivationStatus.PENDING,
        }),
      }),
    );
  });

  it('returns an empty organization-scoped bulk revoke result when no valid pending links exist', async () => {
    prisma.member.findMany.mockResolvedValue([]);

    const result = await service.bulkRevokeActivationLinks(
      'organization-1',
      'admin-1',
    );

    expect(prisma.member.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          organizationId: 'organization-1',
          activationStatus: MemberActivationStatus.PENDING,
        }),
      }),
    );
    expect(result).toMatchObject({
      totalEligible: 0,
      processed: 0,
      revoked: 0,
      skipped: 0,
      failed: 0,
      results: [],
    });
  });

  it('returns an empty organization-scoped bulk resend result when no eligible email accounts exist', async () => {
    prisma.member.findMany.mockResolvedValue([]);

    const result = await service.bulkResendActivationEmails(
      'organization-1',
      'admin-1',
    );

    expect(prisma.member.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          organizationId: 'organization-1',
          email: { not: null },
        }),
      }),
    );
    expect(result.totalEligible).toBe(0);
    expect(result.sent).toBe(0);
    expect(result.results).toEqual([]);
  });

});
