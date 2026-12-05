import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { SecretariatCorrespondenceDirection, SecretariatCorrespondenceStatus } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCorrespondenceDto } from './dto/create-correspondence.dto';
import { UpdateCorrespondenceStatusDto } from './dto/update-correspondence-status.dto';

@Injectable()
export class SecretariatService {
  constructor(private readonly prisma: PrismaService) {}

  async listCorrespondence(organizationId: string, direction?: string) {
    const normalized = direction?.trim().toUpperCase();
    if (normalized && !Object.values(SecretariatCorrespondenceDirection).includes(normalized as SecretariatCorrespondenceDirection)) {
      throw new ConflictException({ code: 'INVALID_CORRESPONDENCE_DIRECTION', message: 'Direction must be INCOMING or OUTGOING.' });
    }
    return this.prisma.secretariatCorrespondence.findMany({
      where: { organizationId, ...(normalized ? { direction: normalized as SecretariatCorrespondenceDirection } : {}) },
      orderBy: [{ createdAt: 'desc' }, { reference: 'desc' }],
      include: { activities: { orderBy: { createdAt: 'asc' } } },
    });
  }

  async createCorrespondence(organizationId: string, actorUserId: string, dto: CreateCorrespondenceDto) {
    const now = new Date();
    const reference = `SEC-${now.getUTCFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`;
    return this.prisma.$transaction(async (tx) => {
      const record = await tx.secretariatCorrespondence.create({
        data: {
          organizationId, reference, direction: dto.direction,
          subject: dto.subject.trim(), sender: dto.sender?.trim() || null,
          recipient: dto.recipient?.trim() || null,
          receivedAt: dto.receivedAt ? new Date(dto.receivedAt) : null,
          summary: dto.summary?.trim() || null, recordedBy: actorUserId,
          activities: { create: { actorUserId, action: 'REGISTERED', note: 'Correspondence record created.', toStatus: SecretariatCorrespondenceStatus.REGISTERED } },
        },
        include: { activities: true },
      });
      await tx.auditLog.create({
        data: { organizationId, actorUserId, action: 'CREATE', entityType: 'SecretariatCorrespondence', entityId: record.id, newValue: { reference, direction: record.direction, status: record.status } },
      });
      return record;
    });
  }

  async updateCorrespondenceStatus(id: string, organizationId: string, actorUserId: string, dto: UpdateCorrespondenceStatusDto) {
    const existing = await this.prisma.secretariatCorrespondence.findFirst({ where: { id, organizationId } });
    if (!existing) throw new NotFoundException('Correspondence record not found.');

    const allowed: Record<SecretariatCorrespondenceStatus, SecretariatCorrespondenceStatus[]> = {
      REGISTERED: [SecretariatCorrespondenceStatus.UNDER_REVIEW, SecretariatCorrespondenceStatus.ACTION_REQUIRED, SecretariatCorrespondenceStatus.CLOSED],
      UNDER_REVIEW: [SecretariatCorrespondenceStatus.ACTION_REQUIRED, SecretariatCorrespondenceStatus.CLOSED],
      ACTION_REQUIRED: [SecretariatCorrespondenceStatus.UNDER_REVIEW, SecretariatCorrespondenceStatus.CLOSED],
      CLOSED: [SecretariatCorrespondenceStatus.ARCHIVED],
      ARCHIVED: [],
    };
    if (dto.status !== existing.status && !allowed[existing.status].includes(dto.status)) {
      throw new ConflictException({ code: 'INVALID_CORRESPONDENCE_TRANSITION', message: `A record cannot move from ${existing.status} to ${dto.status}.` });
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.secretariatCorrespondence.update({
        where: { id },
        data: {
          status: dto.status,
          activities: { create: {
            actorUserId, action: dto.status === existing.status ? 'NOTE_ADDED' : 'STATUS_CHANGED',
            note: dto.note?.trim() || null, fromStatus: existing.status, toStatus: dto.status,
          } },
        },
        include: { activities: { orderBy: { createdAt: 'asc' } } },
      });
      await tx.auditLog.create({
        data: { organizationId, actorUserId, action: 'UPDATE', entityType: 'SecretariatCorrespondence', entityId: id,
          oldValue: { status: existing.status }, newValue: { status: updated.status } },
      });
      return updated;
    });
  }
}
