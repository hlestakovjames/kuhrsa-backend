import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import {
  ConversationStatus,
  NotificationType,
  SupportCaseStatus,
} from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateSupportCaseDto } from './dto/create-support-case.dto';
import { CreateSupportMessageDto } from './dto/create-support-message.dto';
import { UpdateSupportCaseDto } from './dto/update-support-case.dto';

@Injectable()
export class SupportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  private async requireMember(userId: string, organizationId: string, memberId?: string | null) {
    if (!memberId) throw new ForbiddenException('A linked KUHRSA member profile is required to use support.');
    const member = await this.prisma.member.findFirst({
      where: { id: memberId, organizationId, userId },
      select: { id: true },
    });
    if (!member) throw new ForbiddenException('Your account is not linked to this member profile.');
    return member;
  }

  private reference() {
    const year = new Date().getFullYear();
    return `SUP-${year}-${randomBytes(4).toString('hex').toUpperCase()}`;
  }

  async createMine(userId: string, organizationId: string, memberId: string | null | undefined, dto: CreateSupportCaseDto) {
    const member = await this.requireMember(userId, organizationId, memberId);
    const subject = dto.subject.trim();
    const description = dto.description.trim();
    if (subject.length < 3 || description.length < 10) {
      throw new BadRequestException('A subject and a description of at least 10 characters are required.');
    }

    return this.prisma.$transaction(async (tx) => {
      const conversation = await tx.conversation.create({
        data: {
          organizationId,
          memberId: member.id,
          subject,
          lastMessageAt: new Date(),
          messages: { create: { senderUserId: userId, body: description } },
        },
      });
      return tx.supportCase.create({
        data: {
          organizationId,
          memberId: member.id,
          conversationId: conversation.id,
          reference: this.reference(),
          subject,
          description,
          category: dto.category,
        },
        include: {
          conversation: {
            include: {
              messages: {
                orderBy: { createdAt: 'asc' },
                include: { sender: { select: { id: true, firstName: true, lastName: true } } },
              },
            },
          },
        },
      });
    });
  }

  async listMine(userId: string, organizationId: string, memberId: string | null | undefined) {
    const member = await this.requireMember(userId, organizationId, memberId);
    return this.prisma.supportCase.findMany({
      where: { organizationId, memberId: member.id },
      orderBy: { updatedAt: 'desc' },
      include: {
        conversation: {
          include: {
            messages: {
              orderBy: { createdAt: 'desc' },
              take: 1,
              select: { id: true, body: true, senderUserId: true, createdAt: true, readAt: true },
            },
            _count: { select: { messages: true } },
          },
        },
      },
    });
  }

  private async findMineOrThrow(id: string, userId: string, organizationId: string, memberId?: string | null) {
    const member = await this.requireMember(userId, organizationId, memberId);
    const supportCase = await this.prisma.supportCase.findFirst({
      where: { id, organizationId, memberId: member.id },
      include: {
        conversation: {
          include: {
            messages: {
              orderBy: { createdAt: 'asc' },
              include: { sender: { select: { id: true, firstName: true, lastName: true } } },
            },
          },
        },
      },
    });
    if (!supportCase) throw new NotFoundException('Support request not found.');
    return supportCase;
  }

  async findMine(id: string, userId: string, organizationId: string, memberId?: string | null) {
    return this.findMineOrThrow(id, userId, organizationId, memberId);
  }

  async replyMine(id: string, userId: string, organizationId: string, memberId: string | null | undefined, dto: CreateSupportMessageDto) {
    const supportCase = await this.findMineOrThrow(id, userId, organizationId, memberId);
    if (supportCase.status === SupportCaseStatus.RESOLVED || supportCase.status === SupportCaseStatus.CLOSED) {
      throw new BadRequestException('This support request is resolved or closed. Open a new request if you need further help.');
    }
    const body = dto.body.trim();
    if (!body) throw new BadRequestException('A message body is required.');
    return this.prisma.$transaction(async (tx) => {
      const message = await tx.message.create({ data: { conversationId: supportCase.conversationId, senderUserId: userId, body } });
      await tx.conversation.update({ where: { id: supportCase.conversationId }, data: { lastMessageAt: message.createdAt } });
      await tx.supportCase.update({
        where: { id },
        data: { status: SupportCaseStatus.IN_PROGRESS, resolvedAt: null },
      });
      return message;
    });
  }

  async listOrganization(organizationId: string, status?: SupportCaseStatus) {
    return this.prisma.supportCase.findMany({
      where: { organizationId, ...(status ? { status } : {}) },
      orderBy: { updatedAt: 'desc' },
      include: {
        member: {
          select: {
            id: true,
            memberNumber: true,
            category: true,
            user: { select: { id: true, firstName: true, lastName: true, email: true } },
          },
        },
        assignedTo: { select: { id: true, firstName: true, lastName: true, email: true } },
        conversation: {
          include: {
            messages: {
              orderBy: { createdAt: 'desc' },
              take: 1,
              select: { id: true, body: true, senderUserId: true, createdAt: true, readAt: true },
            },
            _count: { select: { messages: true } },
          },
        },
      },
    });
  }

  private async findOrganizationOrThrow(id: string, organizationId: string) {
    const supportCase = await this.prisma.supportCase.findFirst({
      where: { id, organizationId },
      include: {
        member: {
          select: {
            id: true,
            memberNumber: true,
            category: true,
            userId: true,
            user: { select: { id: true, firstName: true, lastName: true, email: true } },
          },
        },
        assignedTo: { select: { id: true, firstName: true, lastName: true, email: true } },
        conversation: {
          include: {
            messages: {
              orderBy: { createdAt: 'asc' },
              include: { sender: { select: { id: true, firstName: true, lastName: true } } },
            },
          },
        },
      },
    });
    if (!supportCase) throw new NotFoundException('Support request not found.');
    return supportCase;
  }

  async findOrganization(id: string, organizationId: string) {
    return this.findOrganizationOrThrow(id, organizationId);
  }

  async replyOrganization(id: string, userId: string, organizationId: string, dto: CreateSupportMessageDto) {
    const supportCase = await this.findOrganizationOrThrow(id, organizationId);
    if (supportCase.status === SupportCaseStatus.RESOLVED || supportCase.status === SupportCaseStatus.CLOSED) {
      throw new BadRequestException('Reopen this support request before replying.');
    }
    const body = dto.body.trim();
    if (!body) throw new BadRequestException('A message body is required.');
    const message = await this.prisma.$transaction(async (tx) => {
      const created = await tx.message.create({ data: { conversationId: supportCase.conversationId, senderUserId: userId, body } });
      await tx.conversation.update({ where: { id: supportCase.conversationId }, data: { lastMessageAt: created.createdAt } });
      await tx.supportCase.update({ where: { id }, data: { status: SupportCaseStatus.WAITING_ON_MEMBER, resolvedAt: null } });
      return created;
    });

    if (supportCase.member.userId) {
      try {
        await this.notifications.createMemberInAppNotification(
          supportCase.member.id,
          organizationId,
          NotificationType.GENERAL_NOTICE,
          `Support update: ${supportCase.reference}`,
          body,
          'activityNotifications',
        );
      } catch {
        // The support reply remains persisted if notification creation is unavailable.
      }
    }
    return message;
  }

  async assignOrganizationToSelf(id: string, userId: string, organizationId: string) {
    const current = await this.findOrganizationOrThrow(id, organizationId);
    const staff = await this.prisma.user.findFirst({
      where: { id: userId, organizationId },
      select: { id: true },
    });
    if (!staff) throw new ForbiddenException('The assignee must belong to this organization.');

    await this.prisma.$transaction(async (tx) => {
      await tx.supportCase.update({
        where: { id },
        data: { assignedToUserId: userId },
      });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId: userId,
          action: 'OTHER',
          entityType: 'SupportCase',
          entityId: id,
          oldValue: { assignedToUserId: current.assignedToUserId ?? null },
          newValue: { assignedToUserId: userId },
          reason: 'Support case assigned to the authenticated staff member.',
        },
      });
    });

    return this.findOrganizationOrThrow(id, organizationId);
  }

  async unassignOrganization(id: string, userId: string, organizationId: string) {
    const current = await this.findOrganizationOrThrow(id, organizationId);
    if (!current.assignedToUserId) return current;

    await this.prisma.$transaction(async (tx) => {
      await tx.supportCase.update({
        where: { id },
        data: { assignedToUserId: null },
      });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId: userId,
          action: 'OTHER',
          entityType: 'SupportCase',
          entityId: id,
          oldValue: { assignedToUserId: current.assignedToUserId },
          newValue: { assignedToUserId: null },
          reason: 'Support case assignment cleared by authorized staff.',
        },
      });
    });

    return this.findOrganizationOrThrow(id, organizationId);
  }

  async updateOrganization(id: string, userId: string, organizationId: string, dto: UpdateSupportCaseDto) {
    const current = await this.findOrganizationOrThrow(id, organizationId);
    const status = dto.status;
    const resolved = status === SupportCaseStatus.RESOLVED || status === SupportCaseStatus.CLOSED;
    const reopened = status === SupportCaseStatus.OPEN || status === SupportCaseStatus.IN_PROGRESS || status === SupportCaseStatus.WAITING_ON_MEMBER;

    const updated = await this.prisma.$transaction(async (tx) => {
      const supportCase = await tx.supportCase.update({
        where: { id },
        data: {
          ...(status ? { status, resolvedAt: resolved ? new Date() : null } : {}),
          ...(dto.priority ? { priority: dto.priority } : {}),
        },
      });
      if (status) {
        await tx.conversation.update({
          where: { id: current.conversationId },
          data: { status: resolved ? ConversationStatus.CLOSED : reopened ? ConversationStatus.OPEN : undefined },
        });
      }
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId: userId,
          action: 'OTHER',
          entityType: 'SupportCase',
          entityId: id,
          oldValue: { status: current.status, priority: current.priority },
          newValue: { status: supportCase.status, priority: supportCase.priority },
        },
      });
      return supportCase;
    });
    return updated;
  }
}
