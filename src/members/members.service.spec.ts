import { Test, TestingModule } from '@nestjs/testing';
import {
  MemberActivationStatus,
  MemberCategory,
  MemberSource,
  UserStatus,
} from '../../generated/prisma/client';
import { MembersService } from './members.service';
import { MemberNumberService } from './member-number.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';

describe('MembersService', () => {
  let service: MembersService;
  let prisma: {
    member: { findFirst: jest.Mock };
    $transaction: jest.Mock;
  };
  let notifications: {
    sendMemberWelcome: jest.Mock;
    sendMigrationWelcome: jest.Mock;
  };
  const member = (source: MemberSource) => ({
    id: 'member-1',
    organizationId: 'org-1',
    source,
    memberNumber: 'KUH-001',
    category: MemberCategory.STUDENT,
    email: 'member@example.org',
    phone: '+254700000000',
    activationStatus: MemberActivationStatus.PENDING,
    user: {
      id: 'user-1',
      email: 'member@example.org',
      status: UserStatus.INACTIVE,
    },
  });

  beforeEach(async () => {
    const activation = { expiresAt: new Date('2026-12-13T00:00:00.000Z') };
    const tx = {
      memberActivation: { upsert: jest.fn().mockResolvedValue(activation) },
      member: { update: jest.fn().mockResolvedValue({}) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };

    prisma = {
      member: { findFirst: jest.fn() },
      $transaction: jest.fn((callback: (client: typeof tx) => unknown) =>
        callback(tx),
      ),
    };
    notifications = {
      sendMemberWelcome: jest.fn(),
      sendMigrationWelcome: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MembersService,
        { provide: PrismaService, useValue: prisma },
        { provide: MemberNumberService, useValue: {} },
        { provide: NotificationsService, useValue: notifications },
      ],
    }).compile();

    service = module.get<MembersService>(MembersService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('sends a verification welcome when resending activation for a manual-entry member', async () => {
    prisma.member.findFirst.mockResolvedValue(member(MemberSource.MANUAL_ENTRY));
    notifications.sendMemberWelcome.mockResolvedValue({
      status: 'SENT',
      recipient: 'member@example.org',
    });

    const result = await service.resendActivation('member-1', 'org-1', 'admin-1');

    expect(notifications.sendMemberWelcome).toHaveBeenCalledWith('member-1');
    expect(notifications.sendMigrationWelcome).not.toHaveBeenCalled();
    expect(result.activationGenerated).toBe(true);
    expect(result.notificationDelivery.email.status).toBe('SENT');
    expect(result.notificationDelivery.sms.status).toBe('SKIPPED');
  });

  it.each([
    MemberSource.MIGRATION_IMPORT,
    MemberSource.MIGRATION_MANUAL,
  ])('sends the migration verification email and reports channel outcomes for %s members', async (source) => {
    prisma.member.findFirst.mockResolvedValue(member(source));
    notifications.sendMigrationWelcome.mockResolvedValue([
      { status: 'SENT', recipient: 'member@example.org' },
      { status: 'FAILED', recipient: '+254700000000' },
    ]);

    const result = await service.resendActivation('member-1', 'org-1', 'admin-1');

    expect(notifications.sendMigrationWelcome).toHaveBeenCalledWith(
      'member-1',
      'org-1',
    );
    expect(notifications.sendMemberWelcome).not.toHaveBeenCalled();
    expect(result.activationGenerated).toBe(true);
    expect(result.notificationDelivery.email.status).toBe('SENT');
    expect(result.notificationDelivery.sms.status).toBe('FAILED');
  });

  it('reports failed email delivery without undoing regenerated activation credentials', async () => {
    prisma.member.findFirst.mockResolvedValue(member(MemberSource.MIGRATION_MANUAL));
    notifications.sendMigrationWelcome.mockRejectedValue(
      new Error('Email provider unavailable'),
    );

    const result = await service.resendActivation('member-1', 'org-1', 'admin-1');

    expect(result.activationGenerated).toBe(true);
    expect(result.notificationDelivery.email.status).toBe('FAILED');
    expect(result.notificationDelivery.email.errorMessage).toBe(
      'Email provider unavailable',
    );
    expect(result.notificationDelivery.sms.status).toBe('FAILED');
  });
});
