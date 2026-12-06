import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { CommunicationCampaignStatus, MemberStatus } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CommunicationCampaignsService } from './communication-campaigns.service';

describe('CommunicationCampaignsService', () => {
  const prisma = {
    communicationTemplate: { findMany: jest.fn(), findFirst: jest.fn(), create: jest.fn(), update: jest.fn() },
    communicationTemplateVersion: { create: jest.fn(), findFirst: jest.fn() },
    communicationCampaign: { findMany: jest.fn(), findFirst: jest.fn(), create: jest.fn(), update: jest.fn() },
    member: { count: jest.fn(), findMany: jest.fn() },
    auditLog: { create: jest.fn() },
    $transaction: jest.fn(),
  };
  let service: CommunicationCampaignsService;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation(async (callback: (tx: typeof prisma) => unknown) => callback(prisma));
    service = new CommunicationCampaignsService(prisma as unknown as PrismaService);
  });

  it('rejects unsupported template placeholders before saving content', () => {
    expect(() => (service as any).validateTemplateContent('Hello {{firstName}}', 'Try {{unknownField}}'))
      .toThrow(BadRequestException);
  });



  it('returns real eligible recipients from the same organization with paginated results', async () => {
    prisma.communicationCampaign.findFirst.mockResolvedValue({
      id: 'campaign-1',
      organizationId: 'org-1',
      status: CommunicationCampaignStatus.DRAFT,
      audience: { memberStatus: 'ACTIVE', categories: ['STUDENT'], channels: ['IN_APP', 'EMAIL'] },
      subjectSnapshot: 'Hello {{firstName}}',
      bodySnapshot: 'Member {{memberNumber}}',
    });
    prisma.member.findMany.mockResolvedValue([{
      id: 'member-1',
      memberNumber: 'KUHRSA-001',
      category: 'STUDENT',
      email: 'member@example.com',
      user: { firstName: 'Amina', lastName: 'Otieno' },
    }]);

    const result = await service.previewCampaign('campaign-1', 'org-1', 1, 25);

    expect(prisma.member.findMany).toHaveBeenCalledWith({
      where: { organizationId: 'org-1', status: MemberStatus.ACTIVE, category: { in: ['STUDENT'] } },
      orderBy: [{ memberNumber: 'asc' }],
      select: {
        id: true, memberNumber: true, category: true, email: true,
        notificationPreference: { select: { portalEnabled: true, emailEnabled: true, announcements: true } },
        user: { select: { firstName: true, lastName: true } },
      },
    });
    expect(result.eligibleRecipients).toBe(1);
    expect(result.channelTotals).toEqual({ IN_APP: 1, EMAIL: 1 });
    expect(result.recipients[0]).toMatchObject({
      id: 'member-1',
      firstName: 'Amina',
      lastName: 'Otieno',
      memberNumber: 'KUHRSA-001',
      email: 'member@example.com',
    });
    expect(result.pagination).toEqual({ page: 1, limit: 25, totalPages: 1 });
    expect(result.subjectPreview).toBe('Hello Amina');
    expect(result.dispatchEnabled).toBe(false);
  });

  it('does not allow a campaign author to approve their own submission', async () => {
    prisma.communicationCampaign.findFirst.mockResolvedValue({
      id: 'campaign-1',
      organizationId: 'org-1',
      createdByUserId: 'author-1',
      status: CommunicationCampaignStatus.PENDING_APPROVAL,
    });
    await expect(service.approveCampaign('campaign-1', 'org-1', 'author-1'))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.communicationCampaign.update).not.toHaveBeenCalled();
  });

  it('does not expose a dispatch operation from the campaign workflow', () => {
    expect((service as any).dispatchCampaign).toBeUndefined();
  });
});
