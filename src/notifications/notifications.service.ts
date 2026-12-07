import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Resend } from 'resend';

import {
  AttachmentContextType,
  AttachmentStatus,
  MemberSource,
  NotificationChannel,
  NotificationStatus,
  NotificationType,
  Prisma,
} from '../../generated/prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { ObjectStorageService } from '../attachments/object-storage.service';

import { NotificationQueryDto } from './dto/notification-query.dto';
import { SmsService } from './sms/sms.service';
import { buildMemberWelcomeTemplate } from './templates/member-welcome.template';
import { buildMigrationWelcomeTemplate } from './templates/migration-welcome.template';

export type EmailSenderCategory =
  | 'GENERAL'
  | 'VERIFICATION'
  | 'NOTIFICATIONS'
  | 'SECURITY'
  | 'SUPPORT';

export interface CentralEmailMessage {
  senderCategory: EmailSenderCategory;
  recipient: string;
  subject: string;
  html: string;
  text: string;
}

interface MemberNotificationRecord {
  id: string;
  memberNumber: string;
  category: string;
  email: string | null;
  phone: string | null;
  registrationNumber: string | null;
  nationalId: string | null;
  staffNumber: string | null;
  organizationId: string;
  source: MemberSource;
  user: {
    id: string;
    firstName: string | null;
    lastName: string | null;
  } | null;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  private readonly resend: Resend | null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly smsService: SmsService,
    private readonly storage?: ObjectStorageService,
  ) {
    const apiKey = process.env.RESEND_API_KEY?.trim();

    this.resend = apiKey ? new Resend(apiKey) : null;
  }

  private getPortalUrl(): string {
    const portalUrl = process.env.PORTAL_URL?.trim() || 'http://localhost:3000';
    return portalUrl.replace(/\/+$/, '');
  }

  private getEmailSenderCategory(
    type: NotificationType,
  ): EmailSenderCategory {
    const categoryByType: Record<NotificationType, EmailSenderCategory> = {
      [NotificationType.MIGRATION_WELCOME]: 'VERIFICATION',
      [NotificationType.MEMBER_WELCOME]: 'VERIFICATION',
      [NotificationType.ACCOUNT_ACTIVATED]: 'NOTIFICATIONS',
      [NotificationType.MEMBERSHIP_RENEWAL]: 'NOTIFICATIONS',
      [NotificationType.PAYMENT_CONFIRMATION]: 'NOTIFICATIONS',
      [NotificationType.PASSWORD_RESET]: 'SECURITY',
      [NotificationType.GENERAL_NOTICE]: 'GENERAL',
    };

    const category = categoryByType[type];

    if (!category) {
      throw new Error(
        `No approved email sender category is mapped for notification type: ${String(type)}.`,
      );
    }

    return category;
  }

  private getEmailFromCategory(category: EmailSenderCategory): string {
    const environmentKey = `EMAIL_FROM_${category}`;
    const sender = process.env[environmentKey]?.trim();

    if (!sender) {
      throw new Error(
        `Required email sender configuration ${environmentKey} is missing.`,
      );
    }

    return sender;
  }

  private getEmailFrom(type: NotificationType): string {
    return this.getEmailFromCategory(this.getEmailSenderCategory(type));
  }

  /**
   * Shared provider entry point for workflows that need a sender identity
   * before their domain-specific notification type/workflow is introduced.
   * Callers supply content and a category, never a From address or provider.
   */
  async sendEmailWithSender(message: CentralEmailMessage) {
    if (!this.resend) {
      throw new Error('RESEND_API_KEY is not configured.');
    }

    const from = this.getEmailFromCategory(message.senderCategory);
    const replyTo =
      message.senderCategory === 'SUPPORT'
        ? process.env.EMAIL_REPLY_TO_SUPPORT?.trim()
        : undefined;

    const result = await this.resend.emails.send({
      from,
      to: message.recipient,
      ...(replyTo ? { replyTo } : {}),
      subject: message.subject,
      html: message.html,
      text: message.text,
    });

    if (result.error) {
      throw new Error(result.error.message);
    }

    return {
      providerMessageId: result.data?.id || null,
      recipient: message.recipient,
      senderCategory: message.senderCategory,
    };
  }

  private async getMember(
    memberId: string,
    organizationId?: string,
  ): Promise<MemberNotificationRecord> {
    const member = await this.prisma.member.findFirst({
      where: {
        id: memberId,
        ...(organizationId ? { organizationId } : {}),
      },
      select: {
        id: true,
        memberNumber: true,
        category: true,
        email: true,
        phone: true,
        registrationNumber: true,
        nationalId: true,
        staffNumber: true,
        organizationId: true,
        source: true,
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
          },
        },
      },
    });

    if (!member) {
      throw new NotFoundException('Member not found.');
    }

    return member;
  }

  private async createNotification(data: {
    organizationId: string;
    memberId?: string;
    userId?: string;
    type: NotificationType;
    channel: NotificationChannel;
    recipient: string;
    subject?: string;
    templateKey?: string;
    deduplicationKey?: string;
    metadata?: Prisma.InputJsonValue;
    status?: NotificationStatus;
    sentAt?: Date;
  }) {
    return this.prisma.notification.create({
      data: {
        organizationId: data.organizationId,
        memberId: data.memberId,
        userId: data.userId,
        type: data.type,
        channel: data.channel,
        status: data.status ?? NotificationStatus.PENDING,
        sentAt: data.sentAt,
        recipient: data.recipient,
        subject: data.subject,
        templateKey: data.templateKey,
        deduplicationKey: data.deduplicationKey,
        metadata: data.metadata,
      },
    });
  }

  private getOptionalPreferenceKey(
    type: NotificationType,
    templateKey?: string | null,
  ):
    | 'membershipReminders'
    | 'eventReminders'
    | 'financeNotifications'
    | 'announcements'
    | 'activityNotifications'
    | null {
    // Activation, security, welcome and payment-confirmation messages are
    // transactional and cannot be disabled through optional preferences.
    if (
      type === NotificationType.MEMBER_WELCOME ||
      type === NotificationType.MIGRATION_WELCOME ||
      type === NotificationType.ACCOUNT_ACTIVATED ||
      type === NotificationType.PAYMENT_CONFIRMATION ||
      type === NotificationType.PASSWORD_RESET
    ) return null;

    if (templateKey === 'event-lifecycle') return 'eventReminders';
    if (templateKey === 'membership-reminder') return 'membershipReminders';
    if (templateKey === 'activity-notification') return 'activityNotifications';
    if (templateKey === 'finance-notice') return 'financeNotifications';
    if (type === NotificationType.MEMBERSHIP_RENEWAL) return 'membershipReminders';
    if (type === NotificationType.GENERAL_NOTICE) return 'announcements';
    return null;
  }

  private async getPreferenceValues(memberId: string) {
    const preferences = await this.prisma.memberNotificationPreference.findUnique({
      where: { memberId },
      select: {
        portalEnabled: true,
        emailEnabled: true,
        membershipReminders: true,
        eventReminders: true,
        financeNotifications: true,
        announcements: true,
        activityNotifications: true,
      },
    });

    // No saved row means the member has never changed preferences. Preserve
    // the pre-preferences delivery behaviour by enabling all optional paths.
    return preferences ?? {
      portalEnabled: true,
      emailEnabled: true,
      membershipReminders: true,
      eventReminders: true,
      financeNotifications: true,
      announcements: true,
      activityNotifications: true,
    };
  }

  private async isOptionalNotificationEnabled(
    memberId: string,
    channel: NotificationChannel,
    type: NotificationType,
    templateKey?: string | null,
  ) {
    const category = this.getOptionalPreferenceKey(type, templateKey);
    if (!category) return true;

    const preferences = await this.getPreferenceValues(memberId);
    const channelEnabled = channel === NotificationChannel.IN_APP
      ? preferences.portalEnabled
      : channel === NotificationChannel.EMAIL
        ? preferences.emailEnabled
        : true;

    return channelEnabled && preferences[category];
  }

  async getMyPreferences(
    userId: string,
    organizationId: string,
    memberId?: string | null,
  ) {
    if (!memberId) throw new NotFoundException('Member profile not found.');
    const member = await this.getMember(memberId, organizationId);
    if (member.user?.id !== userId) throw new NotFoundException('Member profile not found.');

    return this.prisma.memberNotificationPreference.upsert({
      where: { memberId },
      create: { memberId, organizationId },
      update: {},
      select: {
        portalEnabled: true,
        emailEnabled: true,
        membershipReminders: true,
        eventReminders: true,
        financeNotifications: true,
        announcements: true,
        activityNotifications: true,
      },
    });
  }

  async updateMyPreferences(
    userId: string,
    organizationId: string,
    memberId: string | null | undefined,
    updates: {
      portalEnabled?: boolean;
      emailEnabled?: boolean;
      membershipReminders?: boolean;
      eventReminders?: boolean;
      financeNotifications?: boolean;
      announcements?: boolean;
      activityNotifications?: boolean;
    },
  ) {
    if (!memberId) throw new NotFoundException('Member profile not found.');
    const member = await this.getMember(memberId, organizationId);
    if (member.user?.id !== userId) throw new NotFoundException('Member profile not found.');

    return this.prisma.memberNotificationPreference.upsert({
      where: { memberId },
      create: { memberId, organizationId, ...updates },
      update: updates,
      select: {
        portalEnabled: true,
        emailEnabled: true,
        membershipReminders: true,
        eventReminders: true,
        financeNotifications: true,
        announcements: true,
        activityNotifications: true,
      },
    });
  }

  async sendNotification(notificationId: string) {
    const notification = await this.prisma.notification.findUnique({
      where: {
        id: notificationId,
      },
    });

    if (!notification) {
      throw new NotFoundException('Notification not found.');
    }

    if (notification.channel !== NotificationChannel.EMAIL) {
      throw new Error('This notification is not an email notification.');
    }

    if (
      notification.memberId &&
      !(await this.isOptionalNotificationEnabled(
        notification.memberId,
        NotificationChannel.EMAIL,
        notification.type,
        notification.templateKey,
      ))
    ) {
      await this.prisma.notification.update({
        where: { id: notification.id },
        data: { status: NotificationStatus.CANCELLED, errorMessage: null },
      });
      return {
        notificationId: notification.id,
        status: NotificationStatus.CANCELLED,
        providerMessageId: null,
        recipient: notification.recipient,
        errorMessage: null,
        skipped: true,
        reason: 'MEMBER_PREFERENCE_DISABLED',
      };
    }

    await this.prisma.notification.update({
      where: {
        id: notification.id,
      },
      data: {
        attempts: {
          increment: 1,
        },
      },
    });

    try {
      if (!this.resend) {
        throw new Error('RESEND_API_KEY is not configured.');
      }

      const metadata =
        notification.metadata &&
        typeof notification.metadata === 'object' &&
        !Array.isArray(notification.metadata)
          ? notification.metadata
          : {};

      const html =
        typeof metadata.html === 'string'
          ? metadata.html
          : '<p>This is a KUHRSA notification.</p>';

      const text =
        typeof metadata.text === 'string'
          ? metadata.text
          : 'This is a KUHRSA notification.';

      const subject = notification.subject || 'KUHRSA Notification';
      const campaignId = typeof metadata.campaignId === 'string' ? metadata.campaignId : null;
      let providerAttachments: { filename: string; content: string }[] = [];
      if (campaignId) {
        const campaignFiles = await this.prisma.attachment.findMany({
          where: {
            organizationId: notification.organizationId,
            contextType: AttachmentContextType.CAMPAIGN,
            contextId: campaignId,
            status: { not: AttachmentStatus.DELETED },
          },
          orderBy: { createdAt: 'asc' },
          select: { objectKey: true, originalName: true, sizeBytes: true, status: true },
        });
        if (campaignFiles.some((file) => file.status !== AttachmentStatus.AVAILABLE)) {
          throw new Error('Campaign contains an attachment that has not passed malware scanning.');
        }
        const totalBytes = campaignFiles.reduce((total, file) => total + file.sizeBytes, 0);
        if (campaignFiles.length > 5 || totalBytes > 20 * 1024 * 1024) {
          throw new Error('Campaign attachments exceed the delivery limits (5 files / 20 MB total).');
        }
        if (campaignFiles.length && !this.storage) {
          throw new Error('Private attachment storage is unavailable for campaign email delivery.');
        }
        providerAttachments = await Promise.all(campaignFiles.map(async (file) => ({
          filename: file.originalName,
          content: (await this.storage!.downloadObject(file.objectKey)).toString('base64'),
        })));
        const encodedAttachmentBytes = providerAttachments.reduce(
          (total, file) => total + Buffer.byteLength(file.content, 'utf8'),
          0,
        );
        // Keep base64 payload comfortably below common provider message limits;
        // raw object size alone understates the size sent in the JSON request.
        if (encodedAttachmentBytes > 30 * 1024 * 1024) {
          throw new Error('Campaign attachments exceed the email delivery payload limit.');
        }
      }

      const result = await this.resend.emails.send({
        from: this.getEmailFrom(notification.type),
        to: notification.recipient,
        subject,
        html,
        text,
        ...(providerAttachments.length ? { attachments: providerAttachments } : {}),
      });

      if (result.error) {
        throw new Error(result.error.message);
      }

      await this.prisma.notification.update({
        where: {
          id: notification.id,
        },
        data: {
          status: NotificationStatus.SENT,
          sentAt: new Date(),
          failedAt: null,
          errorMessage: null,
          providerMessageId: result.data?.id || null,
        },
      });

      return {
        notificationId: notification.id,
        status: NotificationStatus.SENT,
        providerMessageId: result.data?.id || null,
        recipient: notification.recipient,
        errorMessage: null,
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error
          ? error.message
          : 'Unknown email delivery error.';

      await this.prisma.notification.update({
        where: {
          id: notification.id,
        },
        data: {
          status: NotificationStatus.FAILED,
          failedAt: new Date(),
          errorMessage,
        },
      });

      this.logger.error(
        `Email notification ${notification.id} failed: ${errorMessage}`,
      );

      return {
        notificationId: notification.id,
        status: NotificationStatus.FAILED,
        providerMessageId: null,
        recipient: notification.recipient,
        errorMessage,
      };
    }
  }

  async sendSmsNotification(notificationId: string) {
    const notification = await this.prisma.notification.findUnique({
      where: {
        id: notificationId,
      },
    });

    if (!notification) {
      throw new NotFoundException('Notification not found.');
    }

    if (notification.channel !== NotificationChannel.SMS) {
      throw new Error('This notification is not an SMS notification.');
    }

    const metadata =
      notification.metadata &&
      typeof notification.metadata === 'object' &&
      !Array.isArray(notification.metadata)
        ? notification.metadata
        : {};

    const smsText =
      typeof metadata.smsText === 'string' ? metadata.smsText : '';

    if (!smsText) {
      throw new Error('SMS notification message is missing.');
    }

    await this.prisma.notification.update({
      where: {
        id: notification.id,
      },
      data: {
        attempts: {
          increment: 1,
        },
      },
    });

    try {
      const result = await this.smsService.send(
        notification.recipient,
        smsText,
      );

      const updatedMetadata = {
        ...metadata,
        smsProviderStatus: result.status,
        smsProviderNumber: result.number,
        smsProviderCost: result.cost,
        smsProviderMessage: result.message,
      };

      if (!result.success) {
        const errorMessage =
          result.message || "Africa's Talking rejected the SMS request.";

        await this.prisma.notification.update({
          where: {
            id: notification.id,
          },
          data: {
            status: NotificationStatus.FAILED,
            failedAt: new Date(),
            errorMessage,
            providerMessageId: result.messageId,
            metadata: updatedMetadata,
          },
        });

        return {
          notificationId: notification.id,
          status: NotificationStatus.FAILED,
          providerMessageId: result.messageId,
          recipient: notification.recipient,
          errorMessage,
        };
      }

      await this.prisma.notification.update({
        where: {
          id: notification.id,
        },
        data: {
          status: NotificationStatus.SENT,
          sentAt: new Date(),
          failedAt: null,
          errorMessage: null,
          providerMessageId: result.messageId,
          metadata: updatedMetadata,
        },
      });

      return {
        notificationId: notification.id,
        status: NotificationStatus.SENT,
        providerMessageId: result.messageId,
        recipient: notification.recipient,
        errorMessage: null,
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown SMS delivery error.';

      await this.prisma.notification.update({
        where: {
          id: notification.id,
        },
        data: {
          status: NotificationStatus.FAILED,
          failedAt: new Date(),
          errorMessage,
        },
      });

      this.logger.error(
        `SMS notification ${notification.id} failed: ${errorMessage}`,
      );

      return {
        notificationId: notification.id,
        status: NotificationStatus.FAILED,
        providerMessageId: null,
        recipient: notification.recipient,
        errorMessage,
      };
    }
  }

  async sendMemberWelcome(memberId: string) {
    const member = await this.getMember(memberId);

    if (
      member.source !== MemberSource.MANUAL_ENTRY &&
      member.source !== MemberSource.REGISTRATION
    ) {
      throw new Error(
        'Member welcome notifications are only available for manually entered or newly registered members.',
      );
    }

    if (!member.email) {
      throw new Error('Member does not have an email address.');
    }

    const firstName = member.user?.firstName?.trim() || 'Member';
    const lastName = member.user?.lastName?.trim() || '';

    const activationUrl = `${this.getPortalUrl()}/login?mode=activate`;

    const identifier =
      member.registrationNumber ||
      member.staffNumber ||
      member.nationalId ||
      member.memberNumber;

    const template = buildMemberWelcomeTemplate({
      firstName,
      lastName,
      memberNumber: member.memberNumber,
      category: member.category,
      identifier,
      activationUrl,
    });

    const notification = await this.createNotification({
      organizationId: member.organizationId,
      memberId: member.id,
      type: NotificationType.MEMBER_WELCOME,
      channel: NotificationChannel.EMAIL,
      recipient: member.email,
      subject: template.subject,
      templateKey: 'member-welcome',
      metadata: {
        html: template.html,
        text: template.text,
      },
    });

    return this.sendNotification(notification.id);
  }

  async sendMigrationWelcome(
    memberId: string,
    organizationId?: string,
    channels: { email?: boolean; sms?: boolean } = {},
  ) {
    const member = await this.getMember(memberId, organizationId);

    if (
      member.source !== MemberSource.MIGRATION_IMPORT &&
      member.source !== MemberSource.MIGRATION_MANUAL
    ) {
      throw new Error(
        'Migration welcome notifications are only available for migrated members.',
      );
    }

    const firstName = member.user?.firstName?.trim() || 'Member';

    const lastName = member.user?.lastName?.trim() || '';

    const activationUrl = `${this.getPortalUrl()}/login?mode=activate`;

    const identifier =
      member.registrationNumber ||
      member.staffNumber ||
      member.nationalId ||
      member.memberNumber;

    const template = buildMigrationWelcomeTemplate({
      firstName,
      lastName,
      memberNumber: member.memberNumber,
      category: member.category,
      identifier,
      activationUrl,
    });

    const results: Array<unknown> = [];

    if (channels.email !== false && member.email) {
      const notification = await this.createNotification({
        organizationId: member.organizationId,
        memberId: member.id,
        userId: undefined,
        type: NotificationType.MIGRATION_WELCOME,
        channel: NotificationChannel.EMAIL,
        recipient: member.email,
        subject: template.subject,
        templateKey: 'migration-welcome',
        metadata: {
          html: template.html,
          text: template.text,
        },
      });

      results.push(await this.sendNotification(notification.id));
    }

    if (channels.sms !== false && member.phone) {
      const smsText =
        `KUHRSA: Membership migrated. ` +
        `Member No: ${member.memberNumber}. ` +
        `Activate: ${activationUrl}`;

      const notification = await this.createNotification({
        organizationId: member.organizationId,
        memberId: member.id,
        type: NotificationType.MIGRATION_WELCOME,
        channel: NotificationChannel.SMS,
        recipient: member.phone,
        templateKey: 'migration-welcome-sms',
        metadata: {
          smsText,
        },
      });

      results.push(await this.sendSmsNotification(notification.id));
    }

    return results;
  }

  async sendMigrationWelcomeSmsOnly(memberId: string, organizationId?: string) {
    const member = await this.getMember(memberId, organizationId);

    if (
      member.source !== MemberSource.MIGRATION_IMPORT &&
      member.source !== MemberSource.MIGRATION_MANUAL
    ) {
      throw new Error(
        'Migration welcome notifications are only available for migrated members.',
      );
    }

    if (!member.phone) {
      throw new Error('Member does not have a phone number.');
    }

    const activationUrl = `${this.getPortalUrl()}/login?mode=activate`;

    const smsText =
      `KUHRSA: Membership migrated. ` +
      `Member No: ${member.memberNumber}. ` +
      `Activate: ${activationUrl}`;

    const notification = await this.createNotification({
      organizationId: member.organizationId,
      memberId: member.id,
      type: NotificationType.MIGRATION_WELCOME,
      channel: NotificationChannel.SMS,
      recipient: member.phone,
      templateKey: 'migration-welcome-sms',
      metadata: {
        smsText,
      },
    });

    return this.sendSmsNotification(notification.id);
  }

  async createMemberInAppNotification(
    memberId: string,
    organizationId: string,
    type: NotificationType,
    subject: string,
    message = subject,
    preferenceCategory?:
      | 'membershipReminders'
      | 'eventReminders'
      | 'financeNotifications'
      | 'announcements'
      | 'activityNotifications',
  ) {
    const member = await this.getMember(memberId, organizationId);
    const escapedMessage = message.replace(/[&<>"']/g, (character) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[character] || character);
    const mandatory =
      type === NotificationType.MEMBER_WELCOME ||
      type === NotificationType.MIGRATION_WELCOME ||
      type === NotificationType.ACCOUNT_ACTIVATED ||
      type === NotificationType.PAYMENT_CONFIRMATION ||
      type === NotificationType.PASSWORD_RESET;
    const category = mandatory
      ? null
      : preferenceCategory ?? this.getOptionalPreferenceKey(type, 'member-in-app');
    const preferences = category ? await this.getPreferenceValues(member.id) : null;
    const categoryEnabled = category ? preferences![category] : true;
    const allowPortal = categoryEnabled && (preferences?.portalEnabled ?? true);
    const allowEmail = categoryEnabled && (preferences?.emailEnabled ?? true);
    const notificationTemplateKey = preferenceCategory === 'activityNotifications'
      ? 'activity-notification'
      : preferenceCategory === 'financeNotifications'
        ? 'finance-notice'
        : preferenceCategory === 'eventReminders'
          ? 'event-lifecycle'
          : preferenceCategory === 'membershipReminders'
            ? 'membership-reminder'
            : 'member-notification-email';
    const inAppTemplateKey = preferenceCategory ? notificationTemplateKey : 'member-in-app';

    let inAppNotification: Awaited<ReturnType<typeof this.createNotification>> | null = null;
    let emailNotificationCreated = false;
    if (allowPortal) {
      inAppNotification = await this.createNotification({
        organizationId: member.organizationId,
        memberId: member.id,
        userId: member.user?.id,
        type,
        channel: NotificationChannel.IN_APP,
        recipient: member.memberNumber,
        subject,
        templateKey: inAppTemplateKey,
        metadata: { message },
        status: NotificationStatus.SENT,
        sentAt: new Date(),
      });
    }

    if (allowEmail && member.email) {
      try {
        const emailNotification = await this.createNotification({
          organizationId: member.organizationId,
          memberId: member.id,
          userId: member.user?.id,
          type,
          channel: NotificationChannel.EMAIL,
          recipient: member.email,
          subject,
          templateKey: notificationTemplateKey,
          metadata: {
            text: message,
            html: `<p>${escapedMessage.replace(/\n/g, '<br/>')}</p>`,
          },
        });
        emailNotificationCreated = true;
        await this.sendNotification(emailNotification.id);
      } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown email notification error.';
        this.logger.error(`Email counterpart for portal notification ${inAppNotification?.id ?? 'skipped'} could not be queued: ${errorMessage}`);
      }
    }

    return inAppNotification ?? (emailNotificationCreated
      ? { status: 'EMAIL_ONLY' }
      : { status: 'SKIPPED', reason: 'MEMBER_PREFERENCE_DISABLED' });
  }

  async notifyMemberEvent(
    memberId: string, organizationId: string, eventId: string, eventVersion: string,
    subject: string, message: string,
  ) {
    const member = await this.getMember(memberId, organizationId);
    const preferences = await this.getPreferenceValues(member.id);
    const allowInApp = preferences.portalEnabled && preferences.eventReminders;
    const allowEmail = preferences.emailEnabled && preferences.eventReminders;
    if (!allowInApp && !allowEmail) return { status: 'SKIPPED', reason: 'MEMBER_PREFERENCE_DISABLED' };
    const deduplicationKey = `event:${eventId}:member:${memberId}:${eventVersion}`;
    const inAppDeduplicationKey = `in-app:${deduplicationKey}`;

    // Event lifecycle updates appear in the member portal even when the member
    // has no email address or the external email provider is unavailable.
    const existingInApp = allowInApp ? await this.prisma.notification.findUnique({
      where: { deduplicationKey: inAppDeduplicationKey },
    }) : null;
    if (allowInApp && !existingInApp) {
      try {
        await this.createNotification({
          organizationId: member.organizationId,
          memberId: member.id,
          userId: member.user?.id,
          type: NotificationType.GENERAL_NOTICE,
          channel: NotificationChannel.IN_APP,
          recipient: member.memberNumber,
          subject,
          templateKey: 'event-lifecycle',
          deduplicationKey: inAppDeduplicationKey,
          metadata: { message },
          status: NotificationStatus.SENT,
          sentAt: new Date(),
        });
      } catch (error) {
        if ((error as { code?: string })?.code !== 'P2002') throw error;
      }
    }

    if (!allowEmail || !member.email) {
      return {
        status: allowInApp ? 'IN_APP_CREATED' : 'SKIPPED',
        emailStatus: 'SKIPPED',
        reason: allowEmail ? 'MEMBER_EMAIL_UNAVAILABLE' : 'MEMBER_PREFERENCE_DISABLED',
      };
    }

    const existing = await this.prisma.notification.findUnique({ where: { deduplicationKey } });
    if (existing) {
      // A FAILED delivery may be retried up to three total attempts. The conditional
      // update is the atomic claim: concurrent callers cannot both reclaim it.
      if (existing.status === NotificationStatus.FAILED && existing.attempts < 3) {
        const claimed = await this.prisma.notification.updateMany({
          where: {
            id: existing.id,
            status: NotificationStatus.FAILED,
            attempts: { lt: 3 },
          },
          data: {
            status: NotificationStatus.PENDING,
            failedAt: null,
            errorMessage: null,
          },
        });
        if (claimed.count === 1) return this.sendNotification(existing.id);
      }
      // PENDING means another worker owns delivery (or an earlier worker stopped).
      // SENT is terminal. FAILED after three attempts remains durable for review.
      const latest = await this.prisma.notification.findUnique({ where: { id: existing.id } });
      const retryExhausted = (latest?.attempts ?? existing.attempts) >= 3;
      return {
        notificationId: existing.id,
        status: latest?.status ?? existing.status,
        duplicate: true,
        ...(retryExhausted ? { retryExhausted: true } : {}),
      };
    }
    const escapedMessage = message.replace(/[&<>"']/g, (character) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[character] || character);
    let notification: { id: string };
    try {
      notification = await this.createNotification({
        organizationId: member.organizationId, memberId: member.id, userId: member.user?.id,
        type: NotificationType.GENERAL_NOTICE, channel: NotificationChannel.EMAIL,
        recipient: member.email, subject, templateKey: 'event-lifecycle', deduplicationKey,
        metadata: { text: message, html: `<p>${escapedMessage.replace(/\n/g, '<br/>')}</p>` },
      });
    } catch (error) {
      if ((error as { code?: string })?.code === 'P2002') {
        const duplicate = await this.prisma.notification.findUnique({ where: { deduplicationKey } });
        if (duplicate) {
          return { notificationId: duplicate.id, status: duplicate.status, duplicate: true };
        }
      }
      const errorMessage = error instanceof Error ? error.message : 'Unknown email queueing error.';
      this.logger.error(`Email counterpart for event notification ${deduplicationKey} could not be queued: ${errorMessage}`);
      return { status: 'IN_APP_CREATED', emailStatus: 'FAILED', reason: 'EMAIL_QUEUE_FAILED' };
    }
    return this.sendNotification(notification.id);
  }
  async notifyMemberAccountActivated(
    memberId: string,
    organizationId: string,
  ) {
    return this.createMemberInAppNotification(
      memberId,
      organizationId,
      NotificationType.ACCOUNT_ACTIVATED,
      'Your KUHRSA account has been activated successfully.',
    );
  }

  async notifyMemberPaymentConfirmed(
    memberId: string,
    organizationId: string,
    amount: number | string,
    currency: string,
  ) {
    const formattedAmount = new Intl.NumberFormat('en-KE', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(Number(amount));

    return this.createMemberInAppNotification(
      memberId,
      organizationId,
      NotificationType.PAYMENT_CONFIRMATION,
      `Payment received: ${currency} ${formattedAmount}.`,
    );
  }

  private memberNotificationWhere(
    userId: string,
    organizationId: string,
    memberId?: string | null,
  ): Prisma.NotificationWhereInput {
    return {
      organizationId,
      channel: NotificationChannel.IN_APP,
      OR: [
        { userId },
        ...(memberId ? [{ memberId }] : []),
      ],
    };
  }

  async findMine(
    userId: string,
    organizationId: string,
    memberId: string | null | undefined,
    query: NotificationQueryDto,
  ) {
    const page = Math.max(Number(query.page) || 1, 1);
    const limit = Math.min(Math.max(Number(query.limit) || 25, 1), 100);
    const where: Prisma.NotificationWhereInput = {
      ...this.memberNotificationWhere(userId, organizationId, memberId),
    };

    if (query.type) where.type = query.type;

    if (query.from || query.to) {
      const createdAt: Prisma.DateTimeFilter = {};
      if (query.from) {
        const from = new Date(query.from);
        if (!Number.isNaN(from.getTime())) createdAt.gte = from;
      }
      if (query.to) {
        const to = new Date(query.to);
        if (!Number.isNaN(to.getTime())) createdAt.lte = to;
      }
      where.createdAt = createdAt;
    }

    if (query.search?.trim()) {
      where.subject = {
        contains: query.search.trim(),
        mode: 'insensitive',
      };
    }

    const [notifications, total] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          type: true,
          channel: true,
          status: true,
          subject: true,
          createdAt: true,
          sentAt: true,
          readAt: true,
          metadata: true,
        },
      }),
      this.prisma.notification.count({ where }),
    ]);

    return {
      data: notifications.map((notification) => {
        const metadata =
          notification.metadata &&
          typeof notification.metadata === 'object' &&
          !Array.isArray(notification.metadata)
            ? notification.metadata
            : {};
        return {
          id: notification.id,
          type: notification.type,
          channel: notification.channel,
          status: notification.status,
          subject: notification.subject,
          createdAt: notification.createdAt,
          sentAt: notification.sentAt,
          readAt: notification.readAt,
          message:
            typeof metadata.message === 'string'
              ? metadata.message
              : typeof metadata.text === 'string'
                ? metadata.text
                : null,
          attachments: Array.isArray(metadata.attachments)
            ? metadata.attachments.filter((item): item is { id: string; fileName: string } =>
                !!item && typeof item === 'object' && !Array.isArray(item) &&
                typeof (item as Record<string, unknown>).id === 'string' &&
                typeof (item as Record<string, unknown>).fileName === 'string',
              )
            : [],
        };
      }),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getMyUnreadCount(
    userId: string,
    organizationId: string,
    memberId?: string | null,
  ) {
    const count = await this.prisma.notification.count({
      where: {
        ...this.memberNotificationWhere(userId, organizationId, memberId),
        readAt: null,
      },
    });

    return { unreadCount: count };
  }

  async markMineAsRead(
    notificationId: string,
    userId: string,
    organizationId: string,
    memberId?: string | null,
  ) {
    const where = {
      id: notificationId,
      ...this.memberNotificationWhere(userId, organizationId, memberId),
    };

    const result = await this.prisma.notification.updateMany({
      where: { ...where, readAt: null },
      data: { readAt: new Date() },
    });

    const notification = await this.prisma.notification.findFirst({
      where,
      select: { id: true, readAt: true },
    });

    if (!notification) {
      throw new NotFoundException('Notification not found.');
    }

    return {
      id: notification.id,
      readAt: notification.readAt,
      alreadyRead: result.count === 0,
    };
  }

  async markAllMineAsRead(
    userId: string,
    organizationId: string,
    memberId?: string | null,
  ) {
    const readAt = new Date();
    const result = await this.prisma.notification.updateMany({
      where: {
        ...this.memberNotificationWhere(userId, organizationId, memberId),
        readAt: null,
      },
      data: { readAt },
    });

    return { updatedCount: result.count, readAt };
  }

  async findAll(query: NotificationQueryDto, organizationId: string) {
    const page = Math.max(Number(query.page) || 1, 1);
    const limit = Math.min(Math.max(Number(query.limit) || 25, 1), 100);
    const skip = (page - 1) * limit;
    const where: Prisma.NotificationWhereInput = { organizationId };

    if (query.type) where.type = query.type;
    if (query.channel) where.channel = query.channel;
    if (query.status) where.status = query.status;
    if (query.memberId) where.memberId = query.memberId;
    if (query.userId) where.userId = query.userId;

    if (query.search?.trim()) {
      const search = query.search.trim();
      where.OR = [
        { recipient: { contains: search, mode: 'insensitive' } },
        { subject: { contains: search, mode: 'insensitive' } },
        { errorMessage: { contains: search, mode: 'insensitive' } },
      ];
    }

    if (query.from || query.to) {
      const createdAt: Prisma.DateTimeFilter = {};
      if (query.from) {
        const from = new Date(query.from);
        if (!Number.isNaN(from.getTime())) createdAt.gte = from;
      }
      if (query.to) {
        const to = new Date(query.to);
        if (!Number.isNaN(to.getTime())) createdAt.lte = to;
      }
      where.createdAt = createdAt;
    }

    const [notifications, total] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: {
          member: {
            select: {
              id: true,
              memberNumber: true,
              user: { select: { firstName: true, lastName: true } },
            },
          },
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
            },
          },
        },
      }),
      this.prisma.notification.count({ where }),
    ]);

    return {
      data: notifications,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(notificationId: string, organizationId: string) {
    const notification = await this.prisma.notification.findFirst({
      where: { id: notificationId, organizationId },
      include: {
        member: {
          select: {
            id: true,
            memberNumber: true,
            email: true,
            phone: true,
            user: { select: { firstName: true, lastName: true } },
          },
        },
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
          },
        },
        organization: { select: { id: true, name: true } },
      },
    });

    if (!notification) {
      throw new NotFoundException('Notification not found.');
    }

    return notification;
  }

  async findByMember(
    memberId: string,
    organizationId: string,
    query: NotificationQueryDto,
  ) {
    const member = await this.prisma.member.findFirst({
      where: { id: memberId, organizationId },
      select: { id: true },
    });

    if (!member) {
      throw new NotFoundException('Member not found.');
    }

    return this.findAll({ ...query, memberId }, organizationId);
  }

  async getSummary(organizationId: string) {
    const [total, sent, failed, pending, cancelled, email, sms, inApp] =
      await Promise.all([
        this.prisma.notification.count({ where: { organizationId } }),

        this.prisma.notification.count({
          where: {
            organizationId,
            status: NotificationStatus.SENT,
          },
        }),

        this.prisma.notification.count({
          where: {
            organizationId,
            status: NotificationStatus.FAILED,
          },
        }),

        this.prisma.notification.count({
          where: {
            organizationId,
            status: NotificationStatus.PENDING,
          },
        }),

        this.prisma.notification.count({
          where: {
            organizationId,
            status: NotificationStatus.CANCELLED,
          },
        }),

        this.prisma.notification.count({
          where: {
            organizationId,
            channel: NotificationChannel.EMAIL,
          },
        }),

        this.prisma.notification.count({
          where: {
            organizationId,
            channel: NotificationChannel.SMS,
          },
        }),

        this.prisma.notification.count({
          where: {
            organizationId,
            channel: NotificationChannel.IN_APP,
          },
        }),
      ]);

    return {
      total,
      statuses: {
        sent,
        failed,
        pending,
        cancelled,
      },
      channels: {
        email,
        sms,
        inApp,
      },
    };
  }

  /**
   * Retries every currently failed external delivery in the authenticated
   * organization's scope. Rows are claimed atomically and processed
   * sequentially to avoid a burst of provider requests. In-app records are
   * intentionally excluded because they are not externally deliverable.
   */
  async retryAllFailed(organizationId: string) {
    const eligible = await this.prisma.notification.findMany({
      where: {
        organizationId,
        status: NotificationStatus.FAILED,
        channel: { in: [NotificationChannel.EMAIL, NotificationChannel.SMS] },
      },
      select: { id: true, channel: true },
      orderBy: { createdAt: 'asc' },
    });

    let claimed = 0;
    let sent = 0;
    let failed = 0;
    let skipped = 0;

    for (const notification of eligible) {
      // The conditional update is the per-record claim. A concurrent bulk
      // request or individual retry can win, but cannot also claim this row.
      const claim = await this.prisma.notification.updateMany({
        where: {
          id: notification.id,
          organizationId,
          status: NotificationStatus.FAILED,
          channel: notification.channel,
        },
        data: {
          status: NotificationStatus.PENDING,
          failedAt: null,
          errorMessage: null,
        },
      });

      if (claim.count !== 1) {
        skipped += 1;
        continue;
      }

      claimed += 1;

      try {
        const result =
          notification.channel === NotificationChannel.EMAIL
            ? await this.sendNotification(notification.id)
            : await this.sendSmsNotification(notification.id);

        if (result.status === NotificationStatus.SENT) {
          sent += 1;
        } else {
          failed += 1;
        }
      } catch (error) {
        // A malformed stored payload or validation error must not abort the
        // rest of the batch or leave this claimed record stuck as PENDING.
        const errorMessage =
          error instanceof Error ? error.message : 'Unknown retry error.';

        await this.prisma.notification.updateMany({
          where: {
            id: notification.id,
            organizationId,
            status: NotificationStatus.PENDING,
          },
          data: {
            status: NotificationStatus.FAILED,
            failedAt: new Date(),
            errorMessage,
          },
        });
        failed += 1;
        this.logger.error(
          `Bulk retry for notification ${notification.id} failed: ${errorMessage}`,
        );
      }
    }

    return {
      totalEligible: eligible.length,
      claimed,
      sent,
      failed,
      skipped,
    };
  }

  async retry(notificationId: string, organizationId: string) {
    const notification = await this.prisma.notification.findFirst({
      where: {
        id: notificationId,
        organizationId,
      },
    });

    if (!notification) {
      throw new NotFoundException('Notification not found.');
    }

    if (
      notification.status !== NotificationStatus.FAILED &&
      notification.status !== NotificationStatus.PENDING
    ) {
      throw new Error('Only failed or pending notifications can be retried.');
    }

    if (notification.channel === NotificationChannel.EMAIL) {
      return this.sendNotification(notification.id);
    }

    if (notification.channel === NotificationChannel.SMS) {
      return this.sendSmsNotification(notification.id);
    }

    throw new Error(
      `Retry is not currently supported for ${notification.channel} notifications.`,
    );
  }
}
