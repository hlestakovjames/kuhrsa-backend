import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { SecretariatCorrespondenceDirection, SecretariatCorrespondenceStatus, SecretariatDraftStatus } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCorrespondenceDto } from './dto/create-correspondence.dto';
import { UpdateCorrespondenceStatusDto } from './dto/update-correspondence-status.dto';
import { CreateLetterDraftDto } from './dto/create-letter-draft.dto';
import { CreateNoticeDraftDto } from './dto/create-notice-draft.dto';
import { UpdateDraftStatusDto } from './dto/update-draft-status.dto';
import { UpdateLetterDraftDto } from './dto/update-letter-draft.dto';
import { UpdateNoticeDraftDto } from './dto/update-notice-draft.dto';
import { CreateSecretariatDocumentDto } from './dto/create-secretariat-document.dto';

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

  private draftTransitions(): Record<SecretariatDraftStatus, SecretariatDraftStatus[]> {
    return {
      DRAFT: [SecretariatDraftStatus.READY_FOR_REVIEW, SecretariatDraftStatus.ARCHIVED],
      READY_FOR_REVIEW: [SecretariatDraftStatus.RETURNED, SecretariatDraftStatus.ARCHIVED],
      RETURNED: [SecretariatDraftStatus.DRAFT, SecretariatDraftStatus.ARCHIVED],
      ARCHIVED: [],
    };
  }

  async listLetterDrafts(organizationId: string) {
    return this.prisma.secretariatLetterDraft.findMany({
      where: { organizationId },
      orderBy: { updatedAt: 'desc' },
      include: { activities: { orderBy: { createdAt: 'asc' } } },
    });
  }

  async createLetterDraft(organizationId: string, actorUserId: string, dto: CreateLetterDraftDto) {
    const reference = `LTR-DRAFT-${randomUUID().slice(0, 8).toUpperCase()}`;
    return this.prisma.$transaction(async (tx) => {
      const record = await tx.secretariatLetterDraft.create({
        data: {
          organizationId, reference, subject: dto.subject.trim(),
          recipient: dto.recipient?.trim() || null, body: dto.body.trim(), createdBy: actorUserId,
          activities: { create: { actorUserId, action: 'DRAFT_CREATED', toStatus: SecretariatDraftStatus.DRAFT } },
        },
        include: { activities: true },
      });
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'CREATE', entityType: 'SecretariatLetterDraft',
        entityId: record.id, newValue: { reference, status: record.status },
      } });
      return record;
    });
  }

  async updateLetterDraftStatus(id: string, organizationId: string, actorUserId: string, dto: UpdateDraftStatusDto) {
    const existing = await this.prisma.secretariatLetterDraft.findFirst({ where: { id, organizationId } });
    if (!existing) throw new NotFoundException('Letter draft not found.');
    if (dto.status !== existing.status && !this.draftTransitions()[existing.status].includes(dto.status)) {
      throw new ConflictException({ code: 'INVALID_DRAFT_TRANSITION', message: 'The requested letter-draft transition is not allowed.' });
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.secretariatLetterDraft.update({
        where: { id }, data: { status: dto.status, activities: { create: {
          actorUserId, action: dto.status === existing.status ? 'NOTE_ADDED' : 'DRAFT_STATUS_CHANGED',
          note: dto.note?.trim() || null, fromStatus: existing.status, toStatus: dto.status,
        } } }, include: { activities: { orderBy: { createdAt: 'asc' } } },
      });
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'UPDATE', entityType: 'SecretariatLetterDraft', entityId: id,
        oldValue: { status: existing.status }, newValue: { status: updated.status },
      } });
      return updated;
    });
  }

  async listNoticeDrafts(organizationId: string) {
    return this.prisma.secretariatNoticeDraft.findMany({
      where: { organizationId },
      orderBy: { updatedAt: 'desc' },
      include: { activities: { orderBy: { createdAt: 'asc' } } },
    });
  }

  async createNoticeDraft(organizationId: string, actorUserId: string, dto: CreateNoticeDraftDto) {
    const reference = `NOTICE-DRAFT-${randomUUID().slice(0, 8).toUpperCase()}`;
    return this.prisma.$transaction(async (tx) => {
      const record = await tx.secretariatNoticeDraft.create({
        data: {
          organizationId, reference, title: dto.title.trim(), body: dto.body.trim(),
          intendedAudience: dto.intendedAudience?.trim() || null, createdBy: actorUserId,
          activities: { create: { actorUserId, action: 'DRAFT_CREATED', toStatus: SecretariatDraftStatus.DRAFT } },
        },
        include: { activities: true },
      });
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'CREATE', entityType: 'SecretariatNoticeDraft',
        entityId: record.id, newValue: { reference, status: record.status },
      } });
      return record;
    });
  }

  async updateNoticeDraftStatus(id: string, organizationId: string, actorUserId: string, dto: UpdateDraftStatusDto) {
    const existing = await this.prisma.secretariatNoticeDraft.findFirst({ where: { id, organizationId } });
    if (!existing) throw new NotFoundException('Notice draft not found.');
    if (dto.status !== existing.status && !this.draftTransitions()[existing.status].includes(dto.status)) {
      throw new ConflictException({ code: 'INVALID_DRAFT_TRANSITION', message: 'The requested notice-draft transition is not allowed.' });
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.secretariatNoticeDraft.update({
        where: { id }, data: { status: dto.status, activities: { create: {
          actorUserId, action: dto.status === existing.status ? 'NOTE_ADDED' : 'DRAFT_STATUS_CHANGED',
          note: dto.note?.trim() || null, fromStatus: existing.status, toStatus: dto.status,
        } } }, include: { activities: { orderBy: { createdAt: 'asc' } } },
      });
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'UPDATE', entityType: 'SecretariatNoticeDraft', entityId: id,
        oldValue: { status: existing.status }, newValue: { status: updated.status },
      } });
      return updated;
    });
  }


  async editLetterDraft(id: string, organizationId: string, actorUserId: string, dto: UpdateLetterDraftDto) {
    const existing = await this.prisma.secretariatLetterDraft.findFirst({ where: { id, organizationId } });
    if (!existing) throw new NotFoundException('Letter draft not found.');
    if (![SecretariatDraftStatus.DRAFT, SecretariatDraftStatus.RETURNED].includes(existing.status)) {
      throw new ConflictException({ code: 'LETTER_DRAFT_NOT_EDITABLE', message: 'Only draft or returned letters can be edited.' });
    }
    if (dto.subject === undefined && dto.recipient === undefined && dto.body === undefined) {
      throw new ConflictException({ code: 'EMPTY_DRAFT_UPDATE', message: 'Provide at least one field to update.' });
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.secretariatLetterDraft.update({
        where: { id },
        data: {
          ...(dto.subject !== undefined ? { subject: dto.subject.trim() } : {}),
          ...(dto.recipient !== undefined ? { recipient: dto.recipient.trim() || null } : {}),
          ...(dto.body !== undefined ? { body: dto.body.trim() } : {}),
          activities: { create: { actorUserId, action: 'DRAFT_CONTENT_EDITED', note: 'Draft content updated.', fromStatus: existing.status, toStatus: existing.status } },
        },
        include: { activities: { orderBy: { createdAt: 'asc' } } },
      });
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'UPDATE', entityType: 'SecretariatLetterDraft', entityId: id,
        oldValue: { subject: existing.subject, recipient: existing.recipient },
        newValue: { subject: updated.subject, recipient: updated.recipient, status: updated.status },
      } });
      return updated;
    });
  }

  async editNoticeDraft(id: string, organizationId: string, actorUserId: string, dto: UpdateNoticeDraftDto) {
    const existing = await this.prisma.secretariatNoticeDraft.findFirst({ where: { id, organizationId } });
    if (!existing) throw new NotFoundException('Notice draft not found.');
    if (![SecretariatDraftStatus.DRAFT, SecretariatDraftStatus.RETURNED].includes(existing.status)) {
      throw new ConflictException({ code: 'NOTICE_DRAFT_NOT_EDITABLE', message: 'Only draft or returned notices can be edited.' });
    }
    if (dto.title === undefined && dto.body === undefined && dto.intendedAudience === undefined) {
      throw new ConflictException({ code: 'EMPTY_DRAFT_UPDATE', message: 'Provide at least one field to update.' });
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.secretariatNoticeDraft.update({
        where: { id },
        data: {
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.body !== undefined ? { body: dto.body.trim() } : {}),
          ...(dto.intendedAudience !== undefined ? { intendedAudience: dto.intendedAudience.trim() || null } : {}),
          activities: { create: { actorUserId, action: 'DRAFT_CONTENT_EDITED', note: 'Draft content updated.', fromStatus: existing.status, toStatus: existing.status } },
        },
        include: { activities: { orderBy: { createdAt: 'asc' } } },
      });
      await tx.auditLog.create({ data: {
        organizationId, actorUserId, action: 'UPDATE', entityType: 'SecretariatNoticeDraft', entityId: id,
        oldValue: { title: existing.title, intendedAudience: existing.intendedAudience },
        newValue: { title: updated.title, intendedAudience: updated.intendedAudience, status: updated.status },
      } });
      return updated;
    });
  }


  async listDocuments(organizationId: string) {
    return this.prisma.secretariatDocument.findMany({
      where: { organizationId },
      orderBy: [{ createdAt: 'desc' }, { reference: 'desc' }],
    });
  }

  async createDocument(organizationId: string, actorUserId: string, dto: CreateSecretariatDocumentDto) {
    const reference = 'DOC-' + new Date().getUTCFullYear() + '-' + randomUUID().slice(0, 8).toUpperCase();
    return this.prisma.$transaction(async (tx) => {
      const record = await tx.secretariatDocument.create({
        data: {
          organizationId, reference, title: dto.title.trim(),
          documentType: dto.documentType.trim(),
          description: dto.description?.trim() || null,
          registeredBy: actorUserId, storageStatus: 'PENDING_STORAGE_LINK',
        },
      });
      await tx.auditLog.create({
        data: { organizationId, actorUserId, action: 'CREATE', entityType: 'SecretariatDocument',
          entityId: record.id, newValue: { reference, documentType: record.documentType, storageStatus: record.storageStatus } },
      });
      return record;
    });
  }

  async getReports(organizationId: string) {
    const [correspondence, letterDrafts, noticeDrafts, documents, pendingStorageLink] = await Promise.all([
      this.prisma.secretariatCorrespondence.groupBy({ by: ['direction', 'status'], where: { organizationId }, _count: { _all: true } }),
      this.prisma.secretariatLetterDraft.groupBy({ by: ['status'], where: { organizationId }, _count: { _all: true } }),
      this.prisma.secretariatNoticeDraft.groupBy({ by: ['status'], where: { organizationId }, _count: { _all: true } }),
      this.prisma.secretariatDocument.count({ where: { organizationId } }),
      this.prisma.secretariatDocument.count({ where: { organizationId, storageStatus: 'PENDING_STORAGE_LINK' } }),
    ]);
    return {
      generatedAt: new Date().toISOString(),
      correspondence: correspondence.map((row) => ({ direction: row.direction, status: row.status, count: row._count._all })),
      letterDrafts: letterDrafts.map((row) => ({ status: row.status, count: row._count._all })),
      noticeDrafts: noticeDrafts.map((row) => ({ status: row.status, count: row._count._all })),
      documents: { total: documents, pendingStorageLink },
    };
  }

}