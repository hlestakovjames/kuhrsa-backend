import { BadRequestException } from '@nestjs/common';
import {
  CommunicationCampaignStatus,
  NotificationStatus,
} from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CampaignDispatchService } from './campaign-dispatch.service';

describe('CampaignDispatchService', () => {
  const prisma = {
    communicationCampaign: { findFirst: jest.fn(), updateMany: jest.fn(), update: jest.fn() },
    member: { findMany: jest.fn(), findFirst: jest.fn() },
    attachment: { findMany: jest.fn().mockResolvedValue([]) },
    notification: { createMany: jest.fn(), findMany: jest.fn(), count: jest.fn(), updateMany: jest.fn() },
    auditLog: { create: jest.fn() },
    $transaction: jest.fn(),
  };
  const notifications = { sendNotification: jest.fn() };
  let service: CampaignDispatchService;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.attachment.findMany.mockResolvedValue([]);
    prisma.$transaction.mockImplementation(async (callback: (tx: typeof prisma) => unknown) => callback(prisma));
    service = new CampaignDispatchService(
      prisma as unknown as PrismaService,
      notifications as unknown as NotificationsService,
    );
  });

  it('refuses to dispatch a campaign that has not been independently approved', async () => {
    prisma.communicationCampaign.findFirst.mockResolvedValue({
      id: 'campaign-1', organizationId: 'org-1', status: CommunicationCampaignStatus.PENDING_APPROVAL,
    });
    await expect(service.startDispatch('campaign-1', 'org-1', 'admin-1'))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.member.findMany).not.toHaveBeenCalled();
    expect(prisma.notification.createMany).not.toHaveBeenCalled();
    expect(notifications.sendNotification).not.toHaveBeenCalled();
  });

  it('does not dispatch when a campaign has attachments that are not available', async () => {
    prisma.communicationCampaign.findFirst.mockResolvedValue({
      id: 'campaign-1', organizationId: 'org-1', status: CommunicationCampaignStatus.APPROVED,
      audience: { categories: [], channels: ['EMAIL'] },
    });
    prisma.attachment.findMany.mockResolvedValue([
      { id: 'attachment-1', originalName: 'notice.pdf', status: 'PENDING_SCAN' },
    ]);

    await expect(service.startDispatch('campaign-1', 'org-1', 'admin-1'))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.member.findMany).not.toHaveBeenCalled();
    expect(prisma.notification.createMany).not.toHaveBeenCalled();
    expect(notifications.sendNotification).not.toHaveBeenCalled();
  });

  it('creates an idempotent recipient snapshot and does not send outside the bounded batch processor', async () => {
    prisma.communicationCampaign.findFirst
      .mockResolvedValueOnce({
        id: 'campaign-1', organizationId: 'org-1', status: CommunicationCampaignStatus.APPROVED,
        audience: { categories: ['STUDENT'], channels: ['IN_APP', 'EMAIL'] },
        subjectSnapshot: 'Hello {{firstName}}',
        bodySnapshot: 'Member {{memberNumber}}',
        title: 'Test announcement',
      })
      .mockResolvedValueOnce({
        id: 'campaign-1', organizationId: 'org-1', status: CommunicationCampaignStatus.DISPATCHING,
      })
      .mockResolvedValueOnce({
        id: 'campaign-1', organizationId: 'org-1', status: CommunicationCampaignStatus.DISPATCHING,
      });
    prisma.member.findMany.mockResolvedValue([{
      id: 'member-1', organizationId: 'org-1', memberNumber: 'KUHRSA-001',
      category: 'STUDENT', email: 'member@example.com',
      user: { id: 'user-1', firstName: 'Amina', lastName: 'Otieno' },
    }]);
    prisma.communicationCampaign.updateMany.mockResolvedValue({ count: 1 });
    prisma.notification.createMany.mockResolvedValue({ count: 2 });
    prisma.notification.findMany.mockResolvedValue([]);
    prisma.notification.count.mockResolvedValue(0);

    const result = await service.startDispatch('campaign-1', 'org-1', 'admin-1');

    expect(prisma.notification.createMany).toHaveBeenCalledWith(expect.objectContaining({
      skipDuplicates: true,
      data: expect.arrayContaining([
        expect.objectContaining({ channel: 'EMAIL', campaignId: 'campaign-1', memberId: 'member-1', recipient: 'member@example.com', subject: 'Hello Amina', deduplicationKey: 'campaign:campaign-1:member:member-1:EMAIL', status: NotificationStatus.PENDING, metadata: expect.objectContaining({ text: 'Member KUHRSA-001' }) }),
        expect.objectContaining({ channel: 'IN_APP', campaignId: 'campaign-1', memberId: 'member-1', recipient: 'KUHRSA-001', subject: 'Test announcement', deduplicationKey: 'campaign:campaign-1:member:member-1:IN_APP', status: NotificationStatus.SENT, metadata: expect.objectContaining({ text: 'Member KUHRSA-001' }) }),
      ]),
    }));
    expect(notifications.sendNotification).not.toHaveBeenCalled();
    expect(result.totalRecipients).toBe(0);
  });
});
