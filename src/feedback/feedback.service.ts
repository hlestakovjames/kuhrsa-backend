import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { MemberFeedbackStatus, NotificationType } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateFeedbackDto } from './dto/create-feedback.dto';
import { UpdateFeedbackDto } from './dto/update-feedback.dto';

@Injectable()
export class FeedbackService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  private async requireMember(userId: string, organizationId: string, memberId?: string | null) {
    if (!memberId) throw new ForbiddenException('A linked KUHRSA member profile is required to submit feedback.');
    const member = await this.prisma.member.findFirst({
      where: { id: memberId, organizationId, userId },
      select: { id: true, userId: true },
    });
    if (!member) throw new ForbiddenException('Your account is not linked to this member profile.');
    return member;
  }

  private reference() {
    return `FDB-${new Date().getFullYear()}-${randomBytes(4).toString('hex').toUpperCase()}`;
  }

  async createMine(userId: string, organizationId: string, memberId: string | null | undefined, dto: CreateFeedbackDto) {
    const member = await this.requireMember(userId, organizationId, memberId);
    const subject = dto.subject.trim();
    const message = dto.message.trim();
    if (subject.length < 3 || message.length < 10) {
      throw new BadRequestException('A subject and feedback message of at least 10 characters are required.');
    }
    return this.prisma.memberFeedback.create({
      data: {
        organizationId,
        memberId: member.id,
        reference: this.reference(),
        subject,
        message,
        category: dto.category,
      },
      select: {
        id: true, reference: true, subject: true, message: true, category: true,
        status: true, staffResponse: true, respondedAt: true, createdAt: true, updatedAt: true,
      },
    });
  }

  async listMine(userId: string, organizationId: string, memberId: string | null | undefined) {
    const member = await this.requireMember(userId, organizationId, memberId);
    return this.prisma.memberFeedback.findMany({
      where: { organizationId, memberId: member.id },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true, reference: true, subject: true, message: true, category: true,
        status: true, staffResponse: true, respondedAt: true, createdAt: true, updatedAt: true,
      },
    });
  }

  async listOrganization(organizationId: string) {
    return this.prisma.memberFeedback.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      include: {
        member: {
          select: {
            id: true,
            memberNumber: true,
            user: { select: { id: true, firstName: true, lastName: true, email: true } },
          },
        },
      },
    });
  }

  async findOrganization(id: string, organizationId: string) {
    const feedback = await this.prisma.memberFeedback.findFirst({
      where: { id, organizationId },
      include: {
        member: {
          select: {
            id: true,
            memberNumber: true,
            user: { select: { id: true, firstName: true, lastName: true, email: true } },
          },
        },
      },
    });
    if (!feedback) throw new NotFoundException('Feedback submission not found.');
    return feedback;
  }

  async updateOrganization(id: string, userId: string, organizationId: string, dto: UpdateFeedbackDto) {
    if (!dto.status && dto.response === undefined) {
      throw new BadRequestException('Provide a status change or a staff response.');
    }
    const current = await this.findOrganization(id, organizationId);
    const response = dto.response?.trim();
    if (dto.response !== undefined && !response) {
      throw new BadRequestException('A staff response cannot be empty.');
    }
    const status = dto.status ?? (response ? MemberFeedbackStatus.RESPONDED : undefined);
    const updated = await this.prisma.$transaction(async (tx) => {
      const record = await tx.memberFeedback.update({
        where: { id },
        data: {
          ...(status ? { status } : {}),
          ...(response ? { staffResponse: response, respondedAt: new Date() } : {}),
        },
      });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId: userId,
          action: 'OTHER',
          entityType: 'MemberFeedback',
          entityId: id,
          oldValue: { status: current.status },
          newValue: { status: record.status, responded: Boolean(response) },
        },
      });
      return record;
    });

    if (response && current.member.user?.id) {
      try {
        await this.notifications.createMemberInAppNotification(
          current.member.id,
          organizationId,
          NotificationType.GENERAL_NOTICE,
          `Feedback update: ${current.reference}`,
          response,
          'activityNotifications',
        );
      } catch {
        // Persisted staff responses remain authoritative if notification delivery is unavailable.
      }
    }
    return updated;
  }
}
