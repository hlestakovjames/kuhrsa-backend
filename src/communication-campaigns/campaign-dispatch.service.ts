import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  AuditAction,
  CommunicationCampaignStatus,
  MemberCategory,
  MemberStatus,
  NotificationChannel,
  NotificationStatus,
  NotificationType,
  Prisma,
} from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';

const BATCH_SIZE = 25;

@Injectable()
export class CampaignDispatchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  private async campaign(id: string, organizationId: string) {
    const campaign = await this.prisma.communicationCampaign.findFirst({
      where: { id, organizationId },
    });
    if (!campaign) throw new NotFoundException('Communication campaign not found.');
    return campaign;
  }

  private categories(audience: Prisma.JsonValue): MemberCategory[] {
    if (!audience || typeof audience !== 'object' || Array.isArray(audience)) return [];
    const values = (audience as Prisma.JsonObject).categories;
    if (!Array.isArray(values)) return [];
    return values.filter((value): value is MemberCategory =>
      typeof value === 'string' && Object.values(MemberCategory).includes(value as MemberCategory),
    );
  }

  private channels(audience: Prisma.JsonValue): ('IN_APP' | 'EMAIL')[] {
    if (!audience || typeof audience !== 'object' || Array.isArray(audience)) return ['EMAIL'];
    const values = (audience as Prisma.JsonObject).channels;
    if (!Array.isArray(values)) return ['EMAIL'];
    const selected = values.filter((value): value is 'IN_APP' | 'EMAIL' => value === 'IN_APP' || value === 'EMAIL');
    return selected.length ? selected : ['EMAIL'];
  }

  private audienceWhere(organizationId: string, categories: MemberCategory[]): Prisma.MemberWhereInput {
    return {
      organizationId,
      status: MemberStatus.ACTIVE,
      ...(categories.length ? { category: { in: categories } } : {}),
    };
  }

  private render(value: string, member: {
    memberNumber: string; category: MemberCategory;
    user: { firstName: string | null; lastName: string | null } | null;
  }) {
    const fields = {
      firstName: member.user?.firstName ?? '',
      lastName: member.user?.lastName ?? '',
      memberNumber: member.memberNumber,
      category: member.category,
    };
    return value.replace(/{{\s*(firstName|lastName|memberNumber|category)\s*}}/g,
      (_match, key: keyof typeof fields) => String(fields[key] ?? ''));
  }

  private escapeHtml(value: string) {
    return value.replace(/[&<>"']/g, (character) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[character] ?? character);
  }

  async startDispatch(id: string, organizationId: string, userId: string) {
    const campaign = await this.campaign(id, organizationId);
    if (campaign.status !== CommunicationCampaignStatus.APPROVED) {
      throw new BadRequestException('Only independently approved campaigns can be dispatched.');
    }

    const campaignAttachments = await this.prisma.attachment.findMany({
      where: {
        organizationId,
        contextType: 'CAMPAIGN',
        contextId: campaign.id,
        status: { not: 'DELETED' },
      },
      select: { id: true, originalName: true, status: true, sizeBytes: true },
    });
    const unavailableAttachments = campaignAttachments.filter((attachment) => attachment.status !== 'AVAILABLE');
    if (unavailableAttachments.length) {
      throw new BadRequestException('This campaign has attachments that are still quarantined or rejected. Complete malware scanning or remove those files before dispatch.');
    }
    if (campaignAttachments.length > 5 || campaignAttachments.reduce((total, file) => total + file.sizeBytes, 0) > 20 * 1024 * 1024) {
      throw new BadRequestException('Campaign attachments exceed the delivery limits (5 files / 20 MB total).');
    }

    const attachmentReferences = campaignAttachments.map((file) => ({ id: file.id, fileName: file.originalName }));
    const selectedChannels = this.channels(campaign.audience);
    const members = await this.prisma.member.findMany({
      where: this.audienceWhere(organizationId, this.categories(campaign.audience)),
      orderBy: { memberNumber: 'asc' },
      select: {
        id: true, organizationId: true, memberNumber: true, category: true, email: true,
        notificationPreference: { select: { portalEnabled: true, emailEnabled: true, announcements: true } },
        user: { select: { id: true, firstName: true, lastName: true } },
      },
    });
    const rows: Prisma.NotificationCreateManyInput[] = [];
    for (const member of members) {
      const preferences = member.notificationPreference;
      const inAppEligible = selectedChannels.includes('IN_APP') && !!member.user &&
        (preferences?.portalEnabled ?? true) && (preferences?.announcements ?? true);
      const emailEligible = selectedChannels.includes('EMAIL') && !!member.email &&
        (preferences?.emailEnabled ?? true) && (preferences?.announcements ?? true);
      if (!inAppEligible && !emailEligible) continue;
      const subject = this.render(campaign.subjectSnapshot, member);
      const body = this.render(campaign.bodySnapshot, member);
      const escapedBody = this.escapeHtml(body);
      const common = {
        organizationId, memberId: member.id, userId: member.user?.id ?? null,
        campaignId: campaign.id, type: NotificationType.GENERAL_NOTICE,
        templateKey: 'campaign-announcement',
      };
      if (inAppEligible) rows.push({
        ...common,
        channel: NotificationChannel.IN_APP,
        status: NotificationStatus.SENT,
        recipient: member.memberNumber,
        subject: campaign.title,
        sentAt: new Date(),
        deduplicationKey: `campaign:${campaign.id}:member:${member.id}:IN_APP`,
        metadata: {
          title: campaign.title, campaignId: campaign.id, campaignTitle: campaign.title,
          text: body, html: `<p>${escapedBody.replace(/\\n/g, '<br/>')}</p>`,
          attachments: attachmentReferences,
        } as Prisma.InputJsonValue,
      });
      if (emailEligible) rows.push({
        ...common,
        channel: NotificationChannel.EMAIL,
        status: NotificationStatus.PENDING,
        recipient: member.email!,
        subject,
        deduplicationKey: `campaign:${campaign.id}:member:${member.id}:EMAIL`,
        metadata: {
          campaignId: campaign.id, campaignTitle: campaign.title,
          text: body, html: `<p>${escapedBody.replace(/\\n/g, '<br/>')}</p>`,
          attachments: attachmentReferences,
        } as Prisma.InputJsonValue,
      });
    }
    if (!rows.length) {
      throw new BadRequestException('No active members currently meet the campaign audience and selected channel preferences.');
    }

    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.communicationCampaign.updateMany({
        where: { id: campaign.id, organizationId, status: CommunicationCampaignStatus.APPROVED },
        data: {
          status: CommunicationCampaignStatus.DISPATCHING,
          dispatchStartedAt: new Date(),
          dispatchCompletedAt: null,
          pausedAt: null,
          cancelledAt: null,
          dispatchedByUserId: userId,
        },
      });
      if (claimed.count !== 1) {
        throw new ConflictException('This campaign has already been started or changed by another administrator.');
      }
      await tx.notification.createMany({ data: rows, skipDuplicates: true });
      await tx.auditLog.create({
        data: {
          organizationId, actorUserId: userId, action: AuditAction.UPDATE,
          entityType: 'CommunicationCampaign', entityId: campaign.id,
          oldValue: { status: CommunicationCampaignStatus.APPROVED },
          newValue: { status: CommunicationCampaignStatus.DISPATCHING, deliveryRecords: rows.length, channels: selectedChannels },
          reason: 'Approved communication campaign dispatch started by an authorized administrator.',
        },
      });
    });

    return this.processBatch(id, organizationId, userId);
  }

  async processBatch(id: string, organizationId: string, userId: string) {
    let campaign = await this.campaign(id, organizationId);
    if (campaign.status !== CommunicationCampaignStatus.DISPATCHING) {
      throw new BadRequestException('Campaign is not currently dispatching. Resume it before processing another batch.');
    }

    const pending = await this.prisma.notification.findMany({
      where: { campaignId: id, organizationId, channel: NotificationChannel.EMAIL, status: NotificationStatus.PENDING },
      orderBy: { createdAt: 'asc' },
      take: BATCH_SIZE,
      select: { id: true, memberId: true, recipient: true },
    });

    let processed = 0;
    for (const notification of pending) {
      campaign = await this.campaign(id, organizationId);
      if (campaign.status !== CommunicationCampaignStatus.DISPATCHING) break;

      const member = notification.memberId ? await this.prisma.member.findFirst({
        where: {
          id: notification.memberId,
          organizationId,
          status: MemberStatus.ACTIVE,
          email: notification.recipient,
          OR: [
            { notificationPreference: null },
            { notificationPreference: { is: { emailEnabled: true, announcements: true } } },
          ],
        },
        select: { id: true },
      }) : null;

      if (!member) {
        await this.prisma.notification.updateMany({
          where: { id: notification.id, status: NotificationStatus.PENDING },
          data: { status: NotificationStatus.CANCELLED, errorMessage: null },
        });
        processed += 1;
        continue;
      }

      const claim = await this.prisma.notification.updateMany({
        where: { id: notification.id, status: NotificationStatus.PENDING },
        data: { status: NotificationStatus.SENDING },
      });
      if (claim.count !== 1) continue;

      await this.notifications.sendNotification(notification.id);
      processed += 1;
    }

    const [pendingCount, sendingCount, failedCount] = await Promise.all([
      this.prisma.notification.count({ where: { campaignId: id, status: NotificationStatus.PENDING } }),
      this.prisma.notification.count({ where: { campaignId: id, status: NotificationStatus.SENDING } }),
      this.prisma.notification.count({ where: { campaignId: id, status: NotificationStatus.FAILED } }),
    ]);

    if (pendingCount === 0 && sendingCount === 0) {
      await this.prisma.communicationCampaign.updateMany({
        where: { id, organizationId, status: CommunicationCampaignStatus.DISPATCHING },
        data: {
          status: failedCount > 0
            ? CommunicationCampaignStatus.PARTIALLY_FAILED
            : CommunicationCampaignStatus.COMPLETED,
          dispatchCompletedAt: new Date(),
        },
      });
    }

    await this.prisma.auditLog.create({
      data: {
        organizationId, actorUserId: userId, action: AuditAction.UPDATE,
        entityType: 'CommunicationCampaign', entityId: id,
        newValue: { processedThisBatch: processed, pending: pendingCount, sending: sendingCount, failed: failedCount },
        reason: 'Communication campaign delivery batch processed.',
      },
    });

    return this.getDeliverySummary(id, organizationId);
  }

  async pause(id: string, organizationId: string, userId: string) {
    const campaign = await this.campaign(id, organizationId);
    if (campaign.status !== CommunicationCampaignStatus.DISPATCHING) {
      throw new BadRequestException('Only a dispatching campaign can be paused.');
    }
    await this.prisma.communicationCampaign.update({
      where: { id },
      data: { status: CommunicationCampaignStatus.PAUSED, pausedAt: new Date() },
    });
    await this.audit(organizationId, userId, id, 'Campaign dispatch paused. In-flight email requests may finish.');
    return this.getDeliverySummary(id, organizationId);
  }

  async resume(id: string, organizationId: string, userId: string) {
    const campaign = await this.campaign(id, organizationId);
    if (campaign.status !== CommunicationCampaignStatus.PAUSED) {
      throw new BadRequestException('Only a paused campaign can be resumed.');
    }
    await this.prisma.communicationCampaign.update({
      where: { id },
      data: { status: CommunicationCampaignStatus.DISPATCHING, pausedAt: null, dispatchCompletedAt: null },
    });
    await this.audit(organizationId, userId, id, 'Campaign dispatch resumed by an authorized administrator.');
    return this.processBatch(id, organizationId, userId);
  }

  async cancel(id: string, organizationId: string, userId: string) {
    const campaign = await this.campaign(id, organizationId);
    const cancellable: CommunicationCampaignStatus[] = [
      CommunicationCampaignStatus.APPROVED,
      CommunicationCampaignStatus.DISPATCHING,
      CommunicationCampaignStatus.PAUSED,
      CommunicationCampaignStatus.PARTIALLY_FAILED,
    ];
    if (!cancellable.includes(campaign.status)) {
      throw new BadRequestException('This campaign can no longer be cancelled.');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.notification.updateMany({
        where: { campaignId: id, status: NotificationStatus.PENDING },
        data: { status: NotificationStatus.CANCELLED },
      });
      await tx.communicationCampaign.update({
        where: { id },
        data: { status: CommunicationCampaignStatus.CANCELLED, cancelledAt: new Date(), dispatchCompletedAt: new Date() },
      });
      await tx.auditLog.create({
        data: {
          organizationId, actorUserId: userId, action: AuditAction.UPDATE,
          entityType: 'CommunicationCampaign', entityId: id,
          oldValue: { status: campaign.status },
          newValue: { status: CommunicationCampaignStatus.CANCELLED },
          reason: 'Campaign cancelled; pending recipients were cancelled. Already sent messages cannot be recalled.',
        },
      });
    });
    return this.getDeliverySummary(id, organizationId);
  }

  async retryFailed(id: string, organizationId: string, userId: string) {
    const campaign = await this.campaign(id, organizationId);
    if (campaign.status !== CommunicationCampaignStatus.PARTIALLY_FAILED) {
      throw new BadRequestException('Only partially failed campaigns can retry failed recipients.');
    }
    const result = await this.prisma.$transaction(async (tx) => {
      const retried = await tx.notification.updateMany({
        where: { campaignId: id, status: NotificationStatus.FAILED },
        data: { status: NotificationStatus.PENDING, failedAt: null, errorMessage: null },
      });
      if (retried.count < 1) throw new BadRequestException('There are no failed recipients to retry.');
      await tx.communicationCampaign.update({
        where: { id },
        data: { status: CommunicationCampaignStatus.DISPATCHING, dispatchCompletedAt: null },
      });
      await tx.auditLog.create({
        data: {
          organizationId, actorUserId: userId, action: AuditAction.UPDATE,
          entityType: 'CommunicationCampaign', entityId: id,
          oldValue: { status: campaign.status },
          newValue: { status: CommunicationCampaignStatus.DISPATCHING, retryCount: retried.count },
          reason: 'Failed campaign recipients queued for a controlled retry.',
        },
      });
      return retried.count;
    });
    const summary = await this.processBatch(id, organizationId, userId);
    return { ...summary, retryQueued: result };
  }

  async getDeliverySummary(id: string, organizationId: string, page = 1, limit = 25) {
    const campaign = await this.campaign(id, organizationId);
    const safePage = Number.isFinite(page) ? Math.max(1, Math.floor(page)) : 1;
    const safeLimit = Number.isFinite(limit) ? Math.min(100, Math.max(1, Math.floor(limit))) : 25;
    const statuses = [
      NotificationStatus.PENDING, NotificationStatus.SENDING, NotificationStatus.SENT,
      NotificationStatus.FAILED, NotificationStatus.CANCELLED,
    ];
    const counts = await Promise.all(statuses.map(async (status) => [
      status,
      await this.prisma.notification.count({ where: { campaignId: id, organizationId, status } }),
    ] as const));
    const total = counts.reduce((sum, [, count]) => sum + count, 0);
    const channelTotals = {
      IN_APP: Object.fromEntries(await Promise.all(statuses.map(async (status) => [
        status,
        await this.prisma.notification.count({ where: { campaignId: id, organizationId, channel: NotificationChannel.IN_APP, status } }),
      ]))),
      EMAIL: Object.fromEntries(await Promise.all(statuses.map(async (status) => [
        status,
        await this.prisma.notification.count({ where: { campaignId: id, organizationId, channel: NotificationChannel.EMAIL, status } }),
      ]))),
    };
    const records = await this.prisma.notification.findMany({
      where: { campaignId: id, organizationId },
      orderBy: [{ createdAt: 'asc' }],
      skip: (safePage - 1) * safeLimit,
      take: safeLimit,
      include: {
        member: { select: { memberNumber: true, category: true, user: { select: { firstName: true, lastName: true } } } },
      },
    });
    return {
      campaign: {
        id: campaign.id, title: campaign.title, status: campaign.status,
        dispatchStartedAt: campaign.dispatchStartedAt,
        dispatchCompletedAt: campaign.dispatchCompletedAt,
        pausedAt: campaign.pausedAt, cancelledAt: campaign.cancelledAt,
      },
      totals: Object.fromEntries(counts),
      channelTotals,
      totalRecipients: total,
      pagination: { page: safePage, limit: safeLimit, totalPages: Math.ceil(total / safeLimit) },
      recipients: records.map((record) => ({
        id: record.id,
        memberId: record.memberId,
        channel: record.channel,
        name: [record.member?.user?.firstName, record.member?.user?.lastName].filter(Boolean).join(' ') || 'Name not linked',
        memberNumber: record.member?.memberNumber ?? 'Member record unavailable',
        category: record.member?.category ?? null,
        email: record.recipient,
        status: record.status,
        attempts: record.attempts,
        sentAt: record.sentAt,
        failedAt: record.failedAt,
        errorMessage: record.errorMessage,
        providerMessageId: record.providerMessageId,
      })),
    };
  }

  private async audit(organizationId: string, userId: string, campaignId: string, reason: string) {
    await this.prisma.auditLog.create({
      data: {
        organizationId, actorUserId: userId, action: AuditAction.UPDATE,
        entityType: 'CommunicationCampaign', entityId: campaignId,
        reason,
      },
    });
  }
}
