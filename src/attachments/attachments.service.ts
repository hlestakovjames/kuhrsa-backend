import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { AttachmentContextType, AttachmentStatus, AuditAction } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAttachmentIntentDto } from './dto/create-attachment-intent.dto';
import { AttachmentScannerService } from './attachment-scanner.service';
import { ObjectStorageService } from './object-storage.service';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  'application/pdf', 'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'image/jpeg', 'image/png', 'image/webp', 'text/plain',
]);

@Injectable()
export class AttachmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: ObjectStorageService,
    private readonly scanner: AttachmentScannerService,
  ) {}

  async createUploadIntent(organizationId: string, userId: string, dto: CreateAttachmentIntentDto) {
    const contentType = dto.contentType.split(';')[0].trim().toLowerCase();
    if (!ALLOWED_TYPES.has(contentType)) throw new BadRequestException('This file type is not allowed.');
    if (dto.sizeBytes > MAX_FILE_BYTES) throw new BadRequestException('Attachments are limited to 10 MB.');
    if (dto.contextType === AttachmentContextType.CAMPAIGN) {
      if (!dto.contextId) throw new BadRequestException('A campaign ID is required for campaign attachments.');
      const campaign = await this.prisma.communicationCampaign.findFirst({
        where: { id: dto.contextId, organizationId, status: 'DRAFT' }, select: { id: true },
      });
      if (!campaign) throw new NotFoundException('Editable campaign not found.');
      const existingFiles = await this.prisma.attachment.findMany({
        where: { organizationId, contextType: AttachmentContextType.CAMPAIGN, contextId: dto.contextId,
          status: { not: AttachmentStatus.DELETED } },
        select: { sizeBytes: true },
      });
      if (existingFiles.length >= 5) throw new BadRequestException('A campaign can have up to five attachments.');
      const existingBytes = existingFiles.reduce((total, file) => total + file.sizeBytes, 0);
      if (existingBytes + dto.sizeBytes > 20 * 1024 * 1024) {
        throw new BadRequestException('Campaign attachments are limited to 20 MB in total.');
      }
    } else if (dto.contextType !== AttachmentContextType.GENERAL) {
      throw new BadRequestException('This attachment context is not enabled yet.');
    }
    const id = randomUUID();
    const safeName = dto.fileName.normalize('NFKC').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100) || 'attachment';
    const objectKey = `organizations/${organizationId}/attachments/${id}/${safeName}`;
    const uploadUrl = this.storage.sign('PUT', objectKey, 300);
    const attachment = await this.prisma.attachment.create({
      data: { id, organizationId, uploadedByUserId: userId, contextType: dto.contextType, contextId: dto.contextId ?? null,
        objectKey, originalName: dto.fileName, contentType, sizeBytes: dto.sizeBytes, status: AttachmentStatus.PENDING_UPLOAD },
    });
    return {
      attachment: { id: attachment.id, fileName: attachment.originalName, contentType, sizeBytes: attachment.sizeBytes, status: attachment.status },
      uploadUrl, method: 'PUT', expiresInSeconds: 300,
      requiredHeaders: { 'Content-Type': contentType },
    };
  }

  async listCampaign(campaignId: string, organizationId: string) {
    const campaign = await this.prisma.communicationCampaign.findFirst({
      where: { id: campaignId, organizationId },
      select: { id: true },
    });
    if (!campaign) throw new NotFoundException('Campaign not found.');
    return this.prisma.attachment.findMany({
      where: { organizationId, contextType: AttachmentContextType.CAMPAIGN, contextId: campaignId,
        status: { not: AttachmentStatus.DELETED } },
      orderBy: { createdAt: 'desc' },
      select: { id: true, originalName: true, contentType: true, sizeBytes: true, status: true, scanStatus: true, createdAt: true },
    });
  }

  async completeUpload(id: string, organizationId: string, userId: string) {
    const attachment = await this.prisma.attachment.findFirst({
      where: {
        id, organizationId,
        OR: [
          { uploadedByUserId: userId, status: AttachmentStatus.PENDING_UPLOAD },
          { status: AttachmentStatus.PENDING_SCAN },
        ],
      },
    });
    if (!attachment) throw new NotFoundException('Pending attachment not found.');
    await this.storage.verifyObject(attachment.objectKey, attachment.sizeBytes, attachment.contentType);
    const claim = await this.prisma.attachment.updateMany({
      where: {
        id, organizationId, status: attachment.status,
        ...(attachment.status === AttachmentStatus.PENDING_UPLOAD ? { uploadedByUserId: userId } : {}),
      },
      data: {
        status: AttachmentStatus.SCANNING,
        uploadedAt: attachment.uploadedAt ?? new Date(),
        scanStatus: 'SCANNING',
      },
    });
    if (claim.count !== 1) throw new NotFoundException('Attachment is already being processed or is no longer available.');

    let scan: Awaited<ReturnType<AttachmentScannerService['scan']>>;
    try {
      scan = await this.scanner.scan(attachment.objectKey, attachment.originalName, attachment.contentType);
    } catch (error) {
      await this.prisma.attachment.updateMany({
        where: { id, organizationId, status: AttachmentStatus.SCANNING },
        data: { status: AttachmentStatus.PENDING_SCAN, scanStatus: 'UNAVAILABLE' },
      });
      throw error;
    }

    if (scan === 'UNAVAILABLE') {
      await this.prisma.attachment.updateMany({
        where: { id, organizationId, status: AttachmentStatus.SCANNING },
        data: { status: AttachmentStatus.PENDING_SCAN, scanStatus: 'UNAVAILABLE' },
      });
      return {
        id: attachment.id, fileName: attachment.originalName, contentType: attachment.contentType,
        sizeBytes: attachment.sizeBytes, status: AttachmentStatus.PENDING_SCAN,
        note: 'Upload verified. The file remains quarantined until the malware scanner is configured.',
      };
    }
    if (scan === 'INFECTED') {
      await this.storage.deleteObject(attachment.objectKey);
      const rejected = await this.prisma.attachment.updateMany({
        where: { id, organizationId, status: AttachmentStatus.SCANNING },
        data: { status: AttachmentStatus.REJECTED, scanStatus: 'INFECTED' },
      });
      if (rejected.count === 1) {
        await this.prisma.auditLog.create({ data: {
          organizationId, actorUserId: userId, action: AuditAction.UPDATE, entityType: 'Attachment', entityId: id,
          oldValue: { status: AttachmentStatus.SCANNING },
          newValue: { status: AttachmentStatus.REJECTED, scanStatus: 'INFECTED' },
          reason: 'Attachment rejected by malware scanner and removed from private object storage.',
        } });
      }
      return {
        id: attachment.id, fileName: attachment.originalName, status: AttachmentStatus.REJECTED,
        note: 'The file was rejected by malware scanning and removed from object storage.',
      };
    }

    const promoted = await this.prisma.attachment.updateMany({
      where: { id, organizationId, status: AttachmentStatus.SCANNING },
      data: { status: AttachmentStatus.AVAILABLE, scanStatus: 'CLEAN', verifiedAt: new Date() },
    });
    if (promoted.count !== 1) {
      throw new NotFoundException('Attachment was deleted or changed while scanning; it was not made available.');
    }
    return {
      id: attachment.id, fileName: attachment.originalName, contentType: attachment.contentType,
      sizeBytes: attachment.sizeBytes, status: AttachmentStatus.AVAILABLE,
      note: 'Upload verified and malware scan passed.',
    };
  }

  async createMemberDownloadUrl(id: string, organizationId: string, userId: string) {
    const member = await this.prisma.member.findFirst({
      where: { organizationId, userId, status: 'ACTIVE' },
      select: { id: true },
    });
    if (!member) throw new NotFoundException('Member profile not found.');

    const attachment = await this.prisma.attachment.findFirst({
      where: {
        id, organizationId, contextType: AttachmentContextType.CAMPAIGN,
        status: AttachmentStatus.AVAILABLE,
      },
      select: { id: true, objectKey: true, contextId: true },
    });
    if (!attachment?.contextId) throw new NotFoundException('Available attachment not found.');

    const delivered = await this.prisma.notification.findFirst({
      where: {
        organizationId, memberId: member.id, campaignId: attachment.contextId,
        channel: 'IN_APP', status: 'SENT',
      },
      select: { id: true },
    });
    if (!delivered) throw new NotFoundException('Attachment not found.');

    return { downloadUrl: this.storage.sign('GET', attachment.objectKey, 180), expiresInSeconds: 180 };
  }

  async createDownloadUrl(id: string, organizationId: string) {
    const attachment = await this.prisma.attachment.findFirst({ where: { id, organizationId, status: AttachmentStatus.AVAILABLE } });
    if (!attachment) throw new NotFoundException('Available attachment not found.');
    return { downloadUrl: this.storage.sign('GET', attachment.objectKey, 180), expiresInSeconds: 180 };
  }

  async delete(id: string, organizationId: string, userId: string) {
    const attachment = await this.prisma.attachment.findFirst({ where: { id, organizationId } });
    if (!attachment) throw new NotFoundException('Attachment not found.');
    if (attachment.contextType === AttachmentContextType.CAMPAIGN && attachment.contextId) {
      const editableCampaign = await this.prisma.communicationCampaign.findFirst({
        where: { id: attachment.contextId, organizationId, status: { in: ['DRAFT', 'REJECTED'] } },
        select: { id: true },
      });
      if (!editableCampaign) throw new BadRequestException('Attachments can only be removed from an editable campaign draft.');
    }
    await this.storage.deleteObject(attachment.objectKey);
    await this.prisma.attachment.update({ where: { id }, data: { status: AttachmentStatus.DELETED, deletedAt: new Date() } });
    await this.prisma.auditLog.create({ data: {
      organizationId, actorUserId: userId, action: AuditAction.DELETE, entityType: 'Attachment', entityId: id,
      oldValue: { status: attachment.status, fileName: attachment.originalName }, newValue: { status: AttachmentStatus.DELETED },
      reason: 'Attachment deleted from private object storage.',
    } });
    return { success: true };
  }
}
