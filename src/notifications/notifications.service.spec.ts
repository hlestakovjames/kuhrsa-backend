import { NotFoundException } from '@nestjs/common';
import {
  NotificationChannel,
  NotificationStatus,
  NotificationType,
} from '../../generated/prisma/client';
import { NotificationsService } from './notifications.service';

describe('NotificationsService member access', () => {
  const userId = 'user-a';
  const organizationId = 'organization-a';
  const memberId = 'member-a';

  let service: NotificationsService;
  let prisma: {
    memberNotificationPreference: {
      findUnique: jest.Mock;
      upsert: jest.Mock;
    };
    notification: {
      findUnique: jest.Mock;
      findMany: jest.Mock;
      count: jest.Mock;
      updateMany: jest.Mock;
      update: jest.Mock;
      findFirst: jest.Mock;
      create: jest.Mock;
    };
    member: {
      findFirst: jest.Mock;
    };
    attachment: {
      findMany: jest.Mock;
    };
  };

  beforeEach(() => {
    process.env.PORTAL_URL = 'https://portal.example.test';
    prisma = {
      memberNotificationPreference: {
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest.fn().mockImplementation(async ({ create, update }) => ({ ...create, ...update })),
      },
      notification: {
        findUnique: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        update: jest.fn().mockResolvedValue({}),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(async ({ data }) => ({ id: 'notification-1', ...data })),
      },
      attachment: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      member: {
        findFirst: jest.fn().mockResolvedValue({
          id: memberId,
          memberNumber: 'KUHRSA-001',
          category: 'STUDENT',
          email: 'member@example.com',
          phone: '254712345678',
          registrationNumber: null,
          nationalId: null,
          staffNumber: null,
          organizationId,
          source: 'MANUAL_ENTRY',
          user: { id: userId, firstName: 'Test', lastName: 'Member' },
        }),
      },
    };

    service = new NotificationsService(prisma as any, {} as any);
  });

  it('includes clean campaign files as Resend email attachments', async () => {
    process.env.EMAIL_FROM_GENERAL = 'KUHRSA <notices@example.test>';
    prisma.notification.findUnique.mockResolvedValue({
      id: 'campaign-email-1',
      organizationId,
      channel: NotificationChannel.EMAIL,
      recipient: 'member@example.com',
      type: NotificationType.GENERAL_NOTICE,
      subject: 'Campaign notice',
      metadata: { campaignId: 'campaign-1', html: '<p>Notice</p>', text: 'Notice' },
    });
    prisma.attachment.findMany.mockResolvedValue([{
      objectKey: 'org/file/notice.pdf',
      originalName: 'notice.pdf',
      sizeBytes: 3,
      status: 'AVAILABLE',
    }]);
    const downloadObject = jest.fn().mockResolvedValue(Buffer.from('pdf'));
    (service as any).storage = { downloadObject };
    const send = jest.fn().mockResolvedValue({ data: { id: 'resend-1' }, error: null });
    (service as any).resend = { emails: { send } };

    await service.sendNotification('campaign-email-1');

    expect(downloadObject).toHaveBeenCalledWith('org/file/notice.pdf');
    expect(send).toHaveBeenCalledWith(expect.objectContaining({
      to: 'member@example.com',
      attachments: [{ filename: 'notice.pdf', content: Buffer.from('pdf').toString('base64') }],
    }));
    expect(prisma.notification.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'campaign-email-1' },
      data: expect.objectContaining({ status: NotificationStatus.SENT }),
    }));
  });

  it('creates the in-app event notification even when the member has no email address', async () => {
    prisma.member.findFirst.mockResolvedValue({
      id: memberId, memberNumber: 'KUHRSA-001', category: 'STUDENT', email: null,
      phone: null, registrationNumber: null, nationalId: null, staffNumber: null,
      organizationId, source: 'MANUAL_ENTRY', user: { id: userId, firstName: 'Test', lastName: 'Member' },
    });
    await expect(service.notifyMemberEvent(memberId, organizationId, 'event-1', 'registration-1', 'Confirmed', 'You are registered.'))
      .resolves.toEqual({ status: 'IN_APP_CREATED', emailStatus: 'SKIPPED', reason: 'MEMBER_EMAIL_UNAVAILABLE' });
    expect(prisma.notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        channel: NotificationChannel.IN_APP,
        userId,
        memberId,
        metadata: { message: 'You are registered.' },
      }),
    });
  });

  it('does not create a duplicate event email when its idempotency key already exists', async () => {
    prisma.notification.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'existing-notification', status: 'SENT' });
    await expect(service.notifyMemberEvent(memberId, organizationId, 'event-1', 'registration-1', 'Confirmed', 'You are registered.'))
      .resolves.toEqual({ notificationId: 'existing-notification', status: 'SENT', duplicate: true });
    expect(prisma.notification.create).toHaveBeenCalledTimes(1);
    expect(prisma.notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ channel: NotificationChannel.IN_APP }),
    });
  });

  it('atomically reclaims a failed event email for a bounded retry', async () => {
    prisma.notification.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'existing-notification', status: 'FAILED', attempts: 1 });
    prisma.notification.updateMany.mockResolvedValue({ count: 1 });
    const send = jest.spyOn(service, 'sendNotification').mockResolvedValue({ status: 'SENT' } as any);

    await expect(service.notifyMemberEvent(memberId, organizationId, 'event-1', 'registration-1', 'Confirmed', 'You are registered.'))
      .resolves.toEqual({ status: 'SENT' });
    expect(prisma.notification.updateMany).toHaveBeenCalledWith({
      where: { id: 'existing-notification', status: 'FAILED', attempts: { lt: 3 } },
      data: { status: 'PENDING', failedAt: null, errorMessage: null },
    });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('does not retry a failed event email after three attempts', async () => {
    prisma.notification.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'existing-notification', status: 'FAILED', attempts: 3 })
      .mockResolvedValueOnce({ id: 'existing-notification', status: 'FAILED', attempts: 3 });
    const send = jest.spyOn(service, 'sendNotification');
    await expect(service.notifyMemberEvent(memberId, organizationId, 'event-1', 'registration-1', 'Confirmed', 'You are registered.'))
      .resolves.toEqual({ notificationId: 'existing-notification', status: 'FAILED', duplicate: true, retryExhausted: true });
    expect(prisma.notification.updateMany).not.toHaveBeenCalled();
    expect(send).not.toHaveBeenCalled();
  });

  it('creates an in-app account activation notification and queues its email counterpart', async () => {
    const send = jest.spyOn(service, 'sendNotification').mockResolvedValue({ status: 'SENT' } as any);
    const result = await service.notifyMemberAccountActivated(memberId, organizationId);

    expect(prisma.member.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: memberId, organizationId },
      }),
    );
    expect(prisma.notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        organizationId,
        memberId,
        userId,
        type: NotificationType.ACCOUNT_ACTIVATED,
        channel: NotificationChannel.IN_APP,
        status: 'SENT',
        subject: 'Your KUHRSA account has been activated successfully.',
        metadata: { message: 'Your KUHRSA account has been activated successfully.' },
        sentAt: expect.any(Date),
      }),
    });
    expect(prisma.notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        organizationId,
        memberId,
        userId,
        type: NotificationType.ACCOUNT_ACTIVATED,
        channel: NotificationChannel.EMAIL,
        recipient: 'member@example.com',
        templateKey: 'member-notification-email',
        metadata: expect.objectContaining({
          text: 'Your KUHRSA account has been activated successfully.',
        }),
      }),
    });
    expect(send).toHaveBeenCalledTimes(1);
    expect(result.id).toBe('notification-1');
  });

  it('creates an in-app payment confirmation with the confirmed amount and sends the same message by email', async () => {
    const send = jest.spyOn(service, 'sendNotification').mockResolvedValue({ status: 'SENT' } as any);
    await service.notifyMemberPaymentConfirmed(memberId, organizationId, '250', 'KES');

    expect(prisma.notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        organizationId,
        memberId,
        userId,
        type: NotificationType.PAYMENT_CONFIRMATION,
        channel: NotificationChannel.IN_APP,
        status: 'SENT',
        subject: 'Payment received: KES 250.00.',
      }),
    });
    expect(prisma.notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        channel: NotificationChannel.EMAIL,
        recipient: 'member@example.com',
        subject: 'Payment received: KES 250.00.',
      }),
    });
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('keeps the portal notification when the email counterpart fails', async () => {
    const send = jest.spyOn(service, 'sendNotification').mockResolvedValue({
      status: 'FAILED',
      errorMessage: 'Resend unavailable',
    } as any);

    const result = await service.notifyMemberAccountActivated(memberId, organizationId);

    expect(result).toEqual(expect.objectContaining({
      channel: NotificationChannel.IN_APP,
      status: 'SENT',
    }));
    expect(prisma.notification.create).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('lists owned in-app notifications with safe message text but no raw metadata', async () => {
    prisma.notification.findMany.mockResolvedValue([{
      id: 'notification-1',
      type: NotificationType.GENERAL_NOTICE,
      channel: NotificationChannel.IN_APP,
      status: 'SENT',
      subject: 'Event update',
      createdAt: new Date(),
      sentAt: new Date(),
      readAt: null,
      metadata: { message: 'The event venue has changed.', html: '<script>not exposed</script>' },
    }]);

    const result = await service.findMine(userId, organizationId, memberId, {});

    expect(prisma.notification.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          organizationId,
          channel: NotificationChannel.IN_APP,
          OR: [{ userId }, { memberId }],
        },
        select: expect.objectContaining({
          id: true,
          type: true,
          channel: true,
          readAt: true,
          metadata: true,
        }),
      }),
    );
    expect(result.data[0]).toEqual(expect.objectContaining({
      id: 'notification-1',
      message: 'The event venue has changed.',
    }));
    expect(result.data[0]).not.toHaveProperty('metadata');
    const select = prisma.notification.findMany.mock.calls[0][0].select;
    expect(select).not.toHaveProperty('recipient');
    expect(select).not.toHaveProperty('errorMessage');
  });

  it('does not include another member or organization when listing notifications', async () => {
    await service.findMine(userId, organizationId, null, {});

    expect(prisma.notification.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          organizationId,
          channel: NotificationChannel.IN_APP,
          OR: [{ userId }],
        },
      }),
    );
  });

  it('counts only unread in-app notifications for the authenticated account', async () => {
    prisma.notification.count.mockResolvedValue(3);

    await expect(
      service.getMyUnreadCount(userId, organizationId, memberId),
    ).resolves.toEqual({ unreadCount: 3 });

    expect(prisma.notification.count).toHaveBeenCalledWith({
      where: {
        organizationId,
        channel: NotificationChannel.IN_APP,
        OR: [{ userId }, { memberId }],
        readAt: null,
      },
    });
  });

  it('marks only an owned in-app notification as read', async () => {
    const readAt = new Date();
    prisma.notification.updateMany.mockResolvedValue({ count: 1 });
    prisma.notification.findFirst.mockResolvedValue({ id: 'notification-a', readAt });

    const result = await service.markMineAsRead(
      'notification-a',
      userId,
      organizationId,
      memberId,
    );

    expect(prisma.notification.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'notification-a',
        organizationId,
        channel: NotificationChannel.IN_APP,
        OR: [{ userId }, { memberId }],
        readAt: null,
      },
      data: { readAt: expect.any(Date) },
    });
    expect(result).toEqual({
      id: 'notification-a',
      readAt,
      alreadyRead: false,
    });
  });

  it('does not reveal or modify another member notification', async () => {
    prisma.notification.updateMany.mockResolvedValue({ count: 0 });
    prisma.notification.findFirst.mockResolvedValue(null);

    await expect(
      service.markMineAsRead(
        'notification-b',
        userId,
        organizationId,
        memberId,
      ),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.notification.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: 'notification-b',
          organizationId,
          channel: NotificationChannel.IN_APP,
          OR: [{ userId }, { memberId }],
        }),
      }),
    );
  });

  it('marks all unread notifications only within the authenticated account scope', async () => {
    prisma.notification.updateMany.mockResolvedValue({ count: 2 });

    const result = await service.markAllMineAsRead(
      userId,
      organizationId,
      memberId,
    );

    expect(prisma.notification.updateMany).toHaveBeenCalledWith({
      where: {
        organizationId,
        channel: NotificationChannel.IN_APP,
        OR: [{ userId }, { memberId }],
        readAt: null,
      },
      data: { readAt: expect.any(Date) },
    });
    expect(result.updatedCount).toBe(2);
  });

  it('scopes administrative notification listings to the authenticated organization', async () => {
    await service.findAll({}, organizationId);

    expect(prisma.notification.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organizationId },
      }),
    );
    expect(prisma.notification.count).toHaveBeenCalledWith({
      where: { organizationId },
    });
  });

  it('scopes administrative member lookup to the authenticated organization', async () => {
    prisma.member.findFirst.mockResolvedValue(null);

    await expect(
      service.findByMember('member-from-another-org', organizationId, {}),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.member.findFirst).toHaveBeenCalledWith({
      where: {
        id: 'member-from-another-org',
        organizationId,
      },
      select: { id: true },
    });
  });

  it('scopes notification detail lookup to the authenticated organization', async () => {
    await expect(
      service.findOne('notification-from-another-org', organizationId),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.notification.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'notification-from-another-org',
          organizationId,
        },
      }),
    );
  });

  it('retries all failed external notifications sequentially within the organization', async () => {
    prisma.notification.findMany.mockResolvedValue([
      { id: 'failed-email', channel: NotificationChannel.EMAIL },
      { id: 'failed-sms', channel: NotificationChannel.SMS },
    ]);
    prisma.notification.updateMany.mockResolvedValue({ count: 1 });
    const emailRetry = jest.spyOn(service, 'sendNotification').mockResolvedValue({
      notificationId: 'failed-email',
      status: NotificationStatus.SENT,
    } as any);
    const smsRetry = jest.spyOn(service, 'sendSmsNotification').mockResolvedValue({
      notificationId: 'failed-sms',
      status: NotificationStatus.FAILED,
    } as any);

    await expect(service.retryAllFailed(organizationId)).resolves.toEqual({
      totalEligible: 2,
      claimed: 2,
      sent: 1,
      failed: 1,
      skipped: 0,
    });

    expect(prisma.notification.findMany).toHaveBeenCalledWith({
      where: {
        organizationId,
        status: NotificationStatus.FAILED,
        channel: { in: [NotificationChannel.EMAIL, NotificationChannel.SMS] },
      },
      select: { id: true, channel: true },
      orderBy: { createdAt: 'asc' },
    });
    expect(prisma.notification.updateMany).toHaveBeenCalledTimes(2);
    expect(emailRetry).toHaveBeenCalledWith('failed-email');
    expect(smsRetry).toHaveBeenCalledWith('failed-sms');
  });

  it('skips a failed notification that another retry has already claimed', async () => {
    prisma.notification.findMany.mockResolvedValue([
      { id: 'already-claimed', channel: NotificationChannel.EMAIL },
    ]);
    prisma.notification.updateMany.mockResolvedValue({ count: 0 });
    const emailRetry = jest.spyOn(service, 'sendNotification');

    await expect(service.retryAllFailed(organizationId)).resolves.toEqual({
      totalEligible: 1,
      claimed: 0,
      sent: 0,
      failed: 0,
      skipped: 1,
    });
    expect(emailRetry).not.toHaveBeenCalled();
  });

  it('scopes notification retries to the authenticated organization', async () => {
    await expect(
      service.retry('notification-from-another-org', organizationId),
    ).rejects.toBeInstanceOf(NotFoundException);

    expect(prisma.notification.findFirst).toHaveBeenCalledWith({
      where: {
        id: 'notification-from-another-org',
        organizationId,
      },
    });
  });

  it('uses the IN_APP channel for member-facing notification queries', async () => {
    await service.findMine(userId, organizationId, memberId, {
      type: NotificationType.GENERAL_NOTICE,
    });

    expect(prisma.notification.findMany.mock.calls[0][0].where).toEqual({
      organizationId,
      channel: NotificationChannel.IN_APP,
      OR: [{ userId }, { memberId }],
      type: NotificationType.GENERAL_NOTICE,
    });
  });
  
  it('sends the existing member activation welcome email for a public registration source', async () => {
    prisma.member.findFirst.mockResolvedValue({
      id: memberId,
      memberNumber: 'KUHRSA-REG-001',
      category: 'STUDENT',
      email: 'new-member@example.com',
      phone: '254712345678',
      registrationNumber: 'STU-123',
      nationalId: null,
      staffNumber: null,
      organizationId,
      source: 'REGISTRATION',
      user: { id: userId, firstName: 'New', lastName: 'Member' },
    });
    const send = jest.spyOn(service, 'sendNotification').mockResolvedValue({
      notificationId: 'welcome-1',
      status: 'SENT',
    } as any);

    await expect(service.sendMemberWelcome(memberId)).resolves.toEqual(
      expect.objectContaining({ status: 'SENT' }),
    );

    expect(prisma.notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        organizationId,
        memberId,
        type: NotificationType.MEMBER_WELCOME,
        channel: NotificationChannel.EMAIL,
        recipient: 'new-member@example.com',
        templateKey: 'member-welcome',
        subject: 'Welcome to KUHRSA — Activate Your Account',
        metadata: expect.objectContaining({
          text: expect.stringContaining('https://portal.example.test/login?mode=activate'),
        }),
      }),
    });
    expect(send).toHaveBeenCalledWith('notification-1');
  });


  it('cancels an optional email already queued before a member opts out', async () => {
    prisma.notification.findUnique.mockResolvedValue({
      id: 'queued-email',
      memberId,
      type: NotificationType.GENERAL_NOTICE,
      channel: NotificationChannel.EMAIL,
      templateKey: 'member-in-app',
      recipient: 'member@example.com',
    });
    prisma.memberNotificationPreference.findUnique.mockResolvedValue({
      portalEnabled: true,
      emailEnabled: false,
      membershipReminders: true,
      eventReminders: true,
      financeNotifications: true,
      announcements: true,
      activityNotifications: true,
    });

    await expect(service.sendNotification('queued-email')).resolves.toEqual(
      expect.objectContaining({
        status: NotificationStatus.CANCELLED,
        skipped: true,
        reason: 'MEMBER_PREFERENCE_DISABLED',
      }),
    );

    expect(prisma.notification.update).toHaveBeenCalledWith({
      where: { id: 'queued-email' },
      data: { status: NotificationStatus.CANCELLED, errorMessage: null },
    });
  });


  it('suppresses optional announcements when both member channels are disabled', async () => {
    prisma.memberNotificationPreference.findUnique.mockResolvedValue({
      portalEnabled: false, emailEnabled: false, membershipReminders: true,
      eventReminders: true, financeNotifications: true, announcements: false,
      activityNotifications: true,
    });
    await expect(service.createMemberInAppNotification(
      memberId, organizationId, NotificationType.GENERAL_NOTICE, 'Optional announcement',
    )).resolves.toEqual({ status: 'SKIPPED', reason: 'MEMBER_PREFERENCE_DISABLED' });
    expect(prisma.notification.create).not.toHaveBeenCalled();
  });

  it('keeps payment confirmations mandatory when every optional preference is disabled', async () => {
    prisma.memberNotificationPreference.findUnique.mockResolvedValue({
      portalEnabled: false, emailEnabled: false, membershipReminders: false,
      eventReminders: false, financeNotifications: false, announcements: false,
      activityNotifications: false,
    });
    await service.notifyMemberPaymentConfirmed(memberId, organizationId, '250', 'KES');
    expect(prisma.notification.create).toHaveBeenCalledTimes(2);
    expect(prisma.notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ type: NotificationType.PAYMENT_CONFIRMATION, channel: NotificationChannel.IN_APP }),
    });
    expect(prisma.notification.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ type: NotificationType.PAYMENT_CONFIRMATION, channel: NotificationChannel.EMAIL }),
    });
  });

  it('creates enabled defaults only for the authenticated member profile', async () => {
    prisma.memberNotificationPreference.upsert.mockResolvedValue({
      portalEnabled: true, emailEnabled: true, membershipReminders: true,
      eventReminders: true, financeNotifications: true, announcements: true,
      activityNotifications: true,
    });
    await service.getMyPreferences(userId, organizationId, memberId);
    expect(prisma.memberNotificationPreference.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { memberId }, create: { memberId, organizationId } }),
    );
    await expect(service.getMyPreferences('other-user', organizationId, memberId))
      .rejects.toBeInstanceOf(NotFoundException);
  });

  it('suppresses event lifecycle notifications when event reminders are disabled', async () => {
    prisma.memberNotificationPreference.findUnique.mockResolvedValue({
      portalEnabled: false, emailEnabled: false, membershipReminders: true,
      eventReminders: false, financeNotifications: true, announcements: true,
      activityNotifications: true,
    });
    await expect(service.notifyMemberEvent(
      memberId, organizationId, 'event-1', 'version-1', 'Event update', 'Details',
    )).resolves.toEqual({ status: 'SKIPPED', reason: 'MEMBER_PREFERENCE_DISABLED' });
    expect(prisma.notification.create).not.toHaveBeenCalled();
  });

  it('enforces explicit activity preferences on both delivery channels', async () => {
    prisma.memberNotificationPreference.findUnique.mockResolvedValue({
      portalEnabled: true, emailEnabled: true, membershipReminders: true,
      eventReminders: true, financeNotifications: true, announcements: true,
      activityNotifications: false,
    });
    await expect(service.createMemberInAppNotification(
      memberId, organizationId, NotificationType.GENERAL_NOTICE, 'Activity update',
      'An activity changed.', 'activityNotifications',
    )).resolves.toEqual({ status: 'SKIPPED', reason: 'MEMBER_PREFERENCE_DISABLED' });
    expect(prisma.notification.create).not.toHaveBeenCalled();
  });

});
