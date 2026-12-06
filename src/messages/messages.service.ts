import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConversationStatus, NotificationType, Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateConversationDto } from './dto/create-conversation.dto';
import { CreateMessageDto } from './dto/create-message.dto';

@Injectable()
export class MessagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  private async requireMember(userId: string, organizationId: string, memberId?: string | null) {
    if (!memberId) {
      throw new ForbiddenException('A linked KUHRSA member profile is required to use member messaging.');
    }
    const member = await this.prisma.member.findFirst({
      where: { id: memberId, organizationId, userId },
      select: { id: true, userId: true },
    });
    if (!member) throw new ForbiddenException('Your account is not linked to this member profile.');
    return member;
  }

  async listMine(userId: string, organizationId: string, memberId?: string | null) {
    const member = await this.requireMember(userId, organizationId, memberId);
    const conversations = await this.prisma.conversation.findMany({
      where: { organizationId, memberId: member.id },
      orderBy: { lastMessageAt: 'desc' },
      include: {
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { id: true, body: true, senderUserId: true, createdAt: true, readAt: true },
        },
        _count: { select: { messages: true } },
      },
    });
    return conversations.map((conversation) => ({
      ...conversation,
      latestMessage: conversation.messages[0] ?? null,
      messages: undefined,
    }));
  }

  async createMine(userId: string, organizationId: string, memberId: string | null | undefined, dto: CreateConversationDto) {
    const member = await this.requireMember(userId, organizationId, memberId);
    const subject = dto.subject.trim();
    const body = dto.body.trim();
    if (!subject || !body) throw new BadRequestException('A subject and message body are required.');

    return this.prisma.conversation.create({
      data: {
        organizationId,
        memberId: member.id,
        subject,
        lastMessageAt: new Date(),
        messages: { create: { senderUserId: userId, body } },
      },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
          include: { sender: { select: { id: true, firstName: true, lastName: true } } },
        },
      },
    });
  }

  private async findMineOrThrow(id: string, userId: string, organizationId: string, memberId?: string | null) {
    const member = await this.requireMember(userId, organizationId, memberId);
    const conversation = await this.prisma.conversation.findFirst({
      where: { id, organizationId, memberId: member.id },
      include: {
        messages: {
          orderBy: { createdAt: 'asc' },
          include: { sender: { select: { id: true, firstName: true, lastName: true } } },
        },
      },
    });
    if (!conversation) throw new NotFoundException('Conversation not found.');
    return conversation;
  }

  async findMine(id: string, userId: string, organizationId: string, memberId?: string | null) {
    return this.findMineOrThrow(id, userId, organizationId, memberId);
  }

  async replyMine(id: string, userId: string, organizationId: string, memberId: string | null | undefined, dto: CreateMessageDto) {
    const conversation = await this.findMineOrThrow(id, userId, organizationId, memberId);
    if (conversation.status !== ConversationStatus.OPEN) {
      throw new BadRequestException('This conversation is closed. Reopen it by contacting KUHRSA support.');
    }
    const body = dto.body.trim();
    if (!body) throw new BadRequestException('A message body is required.');
    const message = await this.prisma.message.create({ data: { conversationId: id, senderUserId: userId, body } });
    await this.prisma.conversation.update({ where: { id }, data: { lastMessageAt: message.createdAt } });
    return message;
  }

  async markMineRead(id: string, userId: string, organizationId: string, memberId: string | null | undefined) {
    await this.findMineOrThrow(id, userId, organizationId, memberId);
    const result = await this.prisma.message.updateMany({
      where: { conversationId: id, senderUserId: { not: userId }, readAt: null },
      data: { readAt: new Date() },
    });
    return { updatedCount: result.count };
  }

  async listOrganization(organizationId: string, status?: ConversationStatus) {
    const where: Prisma.ConversationWhereInput = {
      organizationId,
      ...(status ? { status } : {}),
    };
    const conversations = await this.prisma.conversation.findMany({
      where,
      orderBy: { lastMessageAt: 'desc' },
      include: {
        member: {
          select: {
            id: true,
            memberNumber: true,
            category: true,
            user: { select: { id: true, firstName: true, lastName: true, email: true } },
          },
        },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: { id: true, body: true, senderUserId: true, createdAt: true, readAt: true },
        },
        _count: { select: { messages: true } },
      },
    });
    return conversations.map((conversation) => ({
      ...conversation,
      latestMessage: conversation.messages[0] ?? null,
      messages: undefined,
    }));
  }

  private async findOrganizationOrThrow(id: string, organizationId: string) {
    const conversation = await this.prisma.conversation.findFirst({
      where: { id, organizationId },
      include: {
        member: {
          select: {
            id: true,
            memberNumber: true,
            userId: true,
            user: { select: { id: true, firstName: true, lastName: true, email: true } },
          },
        },
        messages: {
          orderBy: { createdAt: 'asc' },
          include: { sender: { select: { id: true, firstName: true, lastName: true } } },
        },
      },
    });
    if (!conversation) throw new NotFoundException('Conversation not found.');
    return conversation;
  }

  async findOrganization(id: string, organizationId: string) {
    return this.findOrganizationOrThrow(id, organizationId);
  }

  async replyOrganization(id: string, userId: string, organizationId: string, dto: CreateMessageDto) {
    const conversation = await this.findOrganizationOrThrow(id, organizationId);
    if (conversation.status !== ConversationStatus.OPEN) {
      throw new BadRequestException('This conversation is closed.');
    }
    const body = dto.body.trim();
    if (!body) throw new BadRequestException('A message body is required.');
    const message = await this.prisma.message.create({ data: { conversationId: id, senderUserId: userId, body } });
    await this.prisma.conversation.update({ where: { id }, data: { lastMessageAt: message.createdAt } });

    if (conversation.member.userId) {
      try {
        await this.notifications.createMemberInAppNotification(
          conversation.member.id,
          organizationId,
          NotificationType.GENERAL_NOTICE,
          `New reply: ${conversation.subject}`,
          body,
        );
      } catch {
        // The persisted message remains authoritative if notification delivery is unavailable.
      }
    }
    return message;
  }

  async markOrganizationRead(id: string, userId: string, organizationId: string) {
    await this.findOrganizationOrThrow(id, organizationId);
    const result = await this.prisma.message.updateMany({
      where: { conversationId: id, senderUserId: { not: userId }, readAt: null },
      data: { readAt: new Date() },
    });
    return { updatedCount: result.count };
  }

  async updateStatus(id: string, organizationId: string, status: ConversationStatus) {
    await this.findOrganizationOrThrow(id, organizationId);
    return this.prisma.conversation.update({
      where: { id },
      data: { status },
    });
  }
}
