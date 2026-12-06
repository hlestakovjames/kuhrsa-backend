import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ConversationStatus, NotificationType, SupportCaseCategory, SupportCaseStatus } from '../../generated/prisma/client';
import { SupportService } from './support.service';

describe('SupportService', () => {
  const userId = 'member-user';
  const memberId = 'member-1';
  const organizationId = 'org-1';
  let service: SupportService;
  let prisma: any;
  let notifications: any;

  beforeEach(() => {
    prisma = {
      member: { findFirst: jest.fn().mockResolvedValue({ id: memberId }) },
      user: { findFirst: jest.fn().mockResolvedValue({ id: "staff-user" }) },
      conversation: {
        create: jest.fn().mockResolvedValue({ id: 'conversation-1' }),
        update: jest.fn().mockResolvedValue({}),
      },
      supportCase: {
        create: jest.fn().mockResolvedValue({ id: 'case-1', reference: 'SUP-2026-ABCD' }),
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue({
          id: 'case-1', organizationId, memberId, conversationId: 'conversation-1',
          status: SupportCaseStatus.OPEN, category: SupportCaseCategory.MEMBERSHIP,
          priority: 'NORMAL', reference: 'SUP-2026-ABCD',
          member: { id: memberId, userId }, conversation: { messages: [] },
        }),
        update: jest.fn().mockResolvedValue({ id: 'case-1', status: SupportCaseStatus.RESOLVED }),
      },
      message: { create: jest.fn().mockResolvedValue({ id: 'message-1', createdAt: new Date() }) },
      auditLog: { create: jest.fn().mockResolvedValue({ id: 'audit-1' }) },
      $transaction: jest.fn(async (callback: (tx: any) => unknown) => callback(prisma)),
    };
    notifications = { createMemberInAppNotification: jest.fn().mockResolvedValue({ id: 'notification-1' }) };
    service = new SupportService(prisma, notifications);
  });

  it('scopes member support lists to the authenticated linked member and organization', async () => {
    await service.listMine(userId, organizationId, memberId);
    expect(prisma.member.findFirst).toHaveBeenCalledWith({
      where: { id: memberId, organizationId, userId },
      select: { id: true },
    });
    expect(prisma.supportCase.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { organizationId, memberId },
    }));
  });

  it('rejects member support access without a linked member profile', async () => {
    await expect(service.listMine(userId, organizationId, null)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.supportCase.findMany).not.toHaveBeenCalled();
  });

  it('creates the case, its linked conversation and opening message in one transaction', async () => {
    await service.createMine(userId, organizationId, memberId, {
      subject: 'Membership help',
      description: 'I need help updating my membership details.',
      category: SupportCaseCategory.MEMBERSHIP,
    });
    expect(prisma.$transaction).toHaveBeenCalled();
    expect(prisma.conversation.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        organizationId, memberId, subject: 'Membership help',
        messages: { create: { senderUserId: userId, body: 'I need help updating my membership details.' } },
      }),
    }));
    expect(prisma.supportCase.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ organizationId, memberId, conversationId: 'conversation-1' }),
    }));
  });

  it('does not expose another member support case', async () => {
    prisma.supportCase.findFirst.mockResolvedValue(null);
    await expect(service.findMine('case-other', userId, organizationId, memberId)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('prevents replies to resolved support cases', async () => {
    prisma.supportCase.findFirst.mockResolvedValue({
      id: 'case-1', conversationId: 'conversation-1', status: SupportCaseStatus.RESOLVED,
      member: { id: memberId, userId }, conversation: { messages: [] },
    });
    await expect(service.replyMine('case-1', userId, organizationId, memberId, { body: 'Additional details' }))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.message.create).not.toHaveBeenCalled();
  });

  it('notifies the member through central in-app and email delivery after a staff response', async () => {
    await service.replyOrganization('case-1', 'staff-user', organizationId, { body: 'We are reviewing your request.' });
    expect(notifications.createMemberInAppNotification).toHaveBeenCalledWith(
      memberId, organizationId, NotificationType.GENERAL_NOTICE,
      'Support update: SUP-2026-ABCD', 'We are reviewing your request.',
      'activityNotifications',
    );
  });

  it('keeps the staff response if notification delivery fails', async () => {
    notifications.createMemberInAppNotification.mockRejectedValue(new Error('Email unavailable'));
    await expect(service.replyOrganization('case-1', 'staff-user', organizationId, { body: 'Response persisted' }))
      .resolves.toEqual(expect.objectContaining({ id: 'message-1' }));
  });

  it('assigns a support case to the authenticated staff member within the same organization and audits it', async () => {
    await service.assignOrganizationToSelf('case-1', 'staff-user', organizationId);
    expect(prisma.user.findFirst).toHaveBeenCalledWith({
      where: { id: 'staff-user', organizationId },
      select: { id: true },
    });
    expect(prisma.supportCase.update).toHaveBeenCalledWith({
      where: { id: 'case-1' },
      data: { assignedToUserId: 'staff-user' },
    });
    expect(prisma.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        entityType: 'SupportCase',
        entityId: 'case-1',
        newValue: { assignedToUserId: 'staff-user' },
      }),
    }));
  });

  it('rejects assigning a support case to a user outside the organization', async () => {
    prisma.user.findFirst.mockResolvedValue(null);
    await expect(service.assignOrganizationToSelf('case-1', 'foreign-user', organizationId))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.supportCase.update).not.toHaveBeenCalled();
  });

  it('unassigns a support case and audits the change', async () => {
    prisma.supportCase.findFirst.mockResolvedValue({
      id: 'case-1', organizationId, memberId, conversationId: 'conversation-1',
      assignedToUserId: 'previous-staff', status: SupportCaseStatus.OPEN,
      member: { id: memberId, userId }, conversation: { messages: [] },
    });
    await service.unassignOrganization('case-1', 'staff-user', organizationId);
    expect(prisma.supportCase.update).toHaveBeenCalledWith({
      where: { id: 'case-1' },
      data: { assignedToUserId: null },
    });
    expect(prisma.auditLog.create).toHaveBeenCalled();
  });

  it('closes the linked conversation when staff resolve a support case', async () => {
    await service.updateOrganization('case-1', 'staff-user', organizationId, { status: SupportCaseStatus.RESOLVED });
    expect(prisma.conversation.update).toHaveBeenCalledWith({
      where: { id: 'conversation-1' },
      data: { status: ConversationStatus.CLOSED },
    });
    expect(prisma.auditLog.create).toHaveBeenCalled();
  });
});
