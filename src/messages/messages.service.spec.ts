import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ConversationStatus, NotificationType } from '../../generated/prisma/client';
import { MessagesService } from './messages.service';

describe('MessagesService', () => {
  const userId = 'member-user';
  const memberId = 'member-1';
  const organizationId = 'org-1';
  let service: MessagesService;
  let prisma: any;
  let notifications: any;

  beforeEach(() => {
    prisma = {
      member: { findFirst: jest.fn().mockResolvedValue({ id: memberId, userId }) },
      conversation: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue({ id: 'conversation-1' }),
        findFirst: jest.fn().mockResolvedValue({ id: 'conversation-1', status: ConversationStatus.OPEN, messages: [] }),
        update: jest.fn().mockResolvedValue({}),
      },
      message: {
        create: jest.fn().mockResolvedValue({ id: 'message-1', createdAt: new Date() }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    notifications = { createMemberInAppNotification: jest.fn().mockResolvedValue({ id: 'notification-1' }) };
    service = new MessagesService(prisma, notifications);
  });

  it('scopes a member inbox to the authenticated linked member and organization', async () => {
    await service.listMine(userId, organizationId, memberId);
    expect(prisma.member.findFirst).toHaveBeenCalledWith({
      where: { id: memberId, organizationId, userId },
      select: { id: true, userId: true },
    });
    expect(prisma.conversation.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { organizationId, memberId },
    }));
  });

  it('rejects member messaging when the account has no linked member profile', async () => {
    await expect(service.listMine(userId, organizationId, null)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.conversation.findMany).not.toHaveBeenCalled();
  });

  it('creates a conversation and its first message atomically through nested creation', async () => {
    await service.createMine(userId, organizationId, memberId, { subject: 'Membership query', body: 'Please assist.' });
    expect(prisma.conversation.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        organizationId,
        memberId,
        subject: 'Membership query',
        messages: { create: { senderUserId: userId, body: 'Please assist.' } },
      }),
    }));
  });

  it('does not allow a member to read another member conversation', async () => {
    prisma.conversation.findFirst.mockResolvedValue(null);
    await expect(service.findMine('other-conversation', userId, organizationId, memberId)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('does not allow replies to a closed conversation', async () => {
    prisma.conversation.findFirst.mockResolvedValue({ id: 'conversation-1', status: ConversationStatus.CLOSED, messages: [] });
    await expect(service.replyMine('conversation-1', userId, organizationId, memberId, { body: 'Follow-up' }))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.message.create).not.toHaveBeenCalled();
  });

  it('notifies the member through the central in-app and email notification path after a staff reply', async () => {
    prisma.conversation.findFirst.mockResolvedValue({
      id: 'conversation-1',
      subject: 'Membership query',
      status: ConversationStatus.OPEN,
      member: { id: memberId, userId },
      messages: [],
    });
    await service.replyOrganization('conversation-1', 'staff-user', organizationId, { body: 'We have received your query.' });
    expect(prisma.message.create).toHaveBeenCalledWith({
      data: { conversationId: 'conversation-1', senderUserId: 'staff-user', body: 'We have received your query.' },
    });
    expect(notifications.createMemberInAppNotification).toHaveBeenCalledWith(
      memberId,
      organizationId,
      NotificationType.GENERAL_NOTICE,
      'New reply: Membership query',
      'We have received your query.',
    );
  });

  it('keeps a persisted staff reply even if notification delivery fails', async () => {
    prisma.conversation.findFirst.mockResolvedValue({
      id: 'conversation-1',
      subject: 'Membership query',
      status: ConversationStatus.OPEN,
      member: { id: memberId, userId },
      messages: [],
    });
    notifications.createMemberInAppNotification.mockRejectedValue(new Error('Email provider unavailable'));
    await expect(service.replyOrganization('conversation-1', 'staff-user', organizationId, { body: 'Reply' }))
      .resolves.toEqual(expect.objectContaining({ id: 'message-1' }));
  });

  it('marks only unread messages from other participants as read for the current user', async () => {
    prisma.conversation.findFirst.mockResolvedValue({ id: 'conversation-1', status: ConversationStatus.OPEN, messages: [] });
    await service.markMineRead('conversation-1', userId, organizationId, memberId);
    expect(prisma.message.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { conversationId: 'conversation-1', senderUserId: { not: userId }, readAt: null },
    }));
  });
});
