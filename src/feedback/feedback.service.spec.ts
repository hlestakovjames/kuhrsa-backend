import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { MemberFeedbackCategory, MemberFeedbackStatus, NotificationType } from '../../generated/prisma/client';
import { FeedbackService } from './feedback.service';

describe('FeedbackService', () => {
  const userId = 'member-user';
  const memberId = 'member-1';
  const organizationId = 'org-1';
  let service: FeedbackService;
  let prisma: any;
  let notifications: any;

  beforeEach(() => {
    prisma = {
      member: { findFirst: jest.fn().mockResolvedValue({ id: memberId, userId }) },
      memberFeedback: {
        create: jest.fn().mockResolvedValue({ id: 'feedback-1', reference: 'FDB-2026-ABCD' }),
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue({
          id: 'feedback-1', organizationId, memberId, reference: 'FDB-2026-ABCD',
          status: MemberFeedbackStatus.SUBMITTED,
          member: { id: memberId, user: { id: userId } },
        }),
        update: jest.fn().mockResolvedValue({ id: 'feedback-1', status: MemberFeedbackStatus.RESPONDED }),
      },
      auditLog: { create: jest.fn().mockResolvedValue({ id: 'audit-1' }) },
      $transaction: jest.fn(async (callback: (tx: any) => unknown) => callback(prisma)),
    };
    notifications = { createMemberInAppNotification: jest.fn().mockResolvedValue({ id: 'notification-1' }) };
    service = new FeedbackService(prisma, notifications);
  });

  it('scopes member feedback to the authenticated linked member and organization', async () => {
    await service.listMine(userId, organizationId, memberId);
    expect(prisma.member.findFirst).toHaveBeenCalledWith({
      where: { id: memberId, organizationId, userId },
      select: { id: true, userId: true },
    });
    expect(prisma.memberFeedback.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { organizationId, memberId },
    }));
  });

  it('rejects feedback access without a linked member profile', async () => {
    await expect(service.listMine(userId, organizationId, null)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.memberFeedback.findMany).not.toHaveBeenCalled();
  });

  it('creates feedback under the authenticated member identity', async () => {
    await service.createMine(userId, organizationId, memberId, {
      subject: 'Improve event updates',
      message: 'Please provide earlier notice for upcoming events.',
      category: MemberFeedbackCategory.EVENTS,
    });
    expect(prisma.memberFeedback.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        organizationId, memberId, subject: 'Improve event updates',
        message: 'Please provide earlier notice for upcoming events.',
      }),
    }));
  });

  it('does not expose another organization feedback record', async () => {
    prisma.memberFeedback.findFirst.mockResolvedValue(null);
    await expect(service.findOrganization('foreign-feedback', organizationId)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects empty updates', async () => {
    await expect(service.updateOrganization('feedback-1', 'staff', organizationId, {}))
      .rejects.toBeInstanceOf(BadRequestException);
  });

  it('persists staff responses and notifies the submitting member', async () => {
    await service.updateOrganization('feedback-1', 'staff-user', organizationId, {
      response: 'Thank you. We will review this suggestion.',
    });
    expect(prisma.memberFeedback.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'feedback-1' },
      data: expect.objectContaining({
        status: MemberFeedbackStatus.RESPONDED,
        staffResponse: 'Thank you. We will review this suggestion.',
      }),
    }));
    expect(notifications.createMemberInAppNotification).toHaveBeenCalledWith(
      memberId, organizationId, NotificationType.GENERAL_NOTICE,
      'Feedback update: FDB-2026-ABCD', 'Thank you. We will review this suggestion.',
      'activityNotifications',
    );
    expect(prisma.auditLog.create).toHaveBeenCalled();
  });

  it('keeps a staff response if notification delivery fails', async () => {
    notifications.createMemberInAppNotification.mockRejectedValue(new Error('Delivery unavailable'));
    await expect(service.updateOrganization('feedback-1', 'staff-user', organizationId, {
      response: 'We have recorded your feedback.',
    })).resolves.toEqual(expect.objectContaining({ id: 'feedback-1' }));
  });
});
