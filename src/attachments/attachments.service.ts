import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { AttachmentContextType, AttachmentStatus, AuditAction, Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateAttachmentIntentDto } from './dto/create-attachment-intent.dto';
import { AttachmentScannerService } from './attachment-scanner.service';
import { ObjectStorageService } from './object-storage.service';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_CAMPAIGN_FILES = 5;
const MAX_CAMPAIGN_BYTES = 20 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  'application/pdf', 'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'image/jpeg', 'image/png', 'image/webp', 'text/plain',
]);

export function matchesFileSignature(bytes: Buffer, contentType: string): boolean {
  if (bytes.length === 0) return false;
  switch (contentType) {
    case 'application/pdf':
      return bytes.subarray(0, 5).toString('ascii') === '%PDF-';
    case 'application/msword':
    case 'application/vnd.ms-excel':
      return bytes.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]));
    case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
    case 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':
      return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b &&
        [0x03, 0x05, 0x07].includes(bytes[2]) && [0x04, 0x06, 0x08].includes(bytes[3]);
    case 'image/jpeg':
      return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    case 'image/png':
      return bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case 'image/webp':
      return bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' &&
        bytes.toString('ascii', 8, 12) === 'WEBP';
    case 'text/plain':
      try {
        new TextDecoder('utf-8', { fatal: true }).decode(bytes);
        return !bytes.includes(0);
      } catch {
        return false;
      }
    default:
      return false;
  }
}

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
    if (dto.sizeBytes <= 0 || dto.sizeBytes > MAX_FILE_BYTES) {
      throw new BadRequestException('Attachments must be between 1 byte and 10 MB.');
    }

    // Campaign is the first domain adapter. Other contexts remain disabled until
    // their owning modules supply record-level authorization.
    if (dto.contextType !== AttachmentContextType.CAMPAIGN || !dto.contextId) {
      throw new BadRequestException('This attachment context is not enabled yet.');
    }

    const id = randomUUID();
    const safeName = dto.fileName.normalize('NFKC').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100) || 'attachment';
    const objectKey = `organizations/${organizationId}/attachments/${id}/${safeName}`;
    // Validate storage configuration before reserving quota or creating metadata.
    const uploadUrl = this.storage.sign('PUT', objectKey, 300);

    // Serializable isolation prevents concurrent upload-intent requests from
    // both passing the campaign's file-count and aggregate-size limits.
    let attachment: Awaited<ReturnType<PrismaService['attachment']['create']>> | null = null;
    let lastError: unknown;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        attachment = await this.prisma.$transaction(async (tx) => {
          const campaign = await tx.communicationCampaign.findFirst({
            where: { id: dto.contextId!, organizationId, status: 'DRAFT' },
            select: { id: true },
          });
          if (!campaign) throw new NotFoundException('Editable campaign not found.');

          const existingFiles = await tx.attachment.findMany({
            where: {
              organizationId,
              contextType: AttachmentContextType.CAMPAIGN,
              contextId: dto.contextId!,
              status: { not: AttachmentStatus.DELETED },
            },
            select: { sizeBytes: true },
          });
          if (existingFiles.length >= MAX_CAMPAIGN_FILES) {
            throw new BadRequestException('A campaign can have up to five attachments.');
          }
          const existingBytes = existingFiles.reduce((total, file) => total + file.sizeBytes, 0);
          if (existingBytes + dto.sizeBytes > MAX_CAMPAIGN_BYTES) {
            throw new BadRequestException('Campaign attachments are limited to 20 MB in total.');
          }

          return tx.attachment.create({
            data: {
              id, organizationId, uploadedByUserId: userId,
              contextType: AttachmentContextType.CAMPAIGN, contextId: dto.contextId!,
              objectKey, originalName: dto.fileName, contentType, sizeBytes: dto.sizeBytes,
              status: AttachmentStatus.PENDING_UPLOAD,
            },
          });
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
        break;
      } catch (error) {
        lastError = error;
        if ((error as { code?: string })?.code !== 'P2034' || attempt === 2) throw error;
      }
    }
    if (!attachment) throw lastError;

    return {
      attachment: {
        id: attachment.id, fileName: attachment.originalName, contentType,
        sizeBytes: attachment.sizeBytes, status: attachment.status,
      },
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
      where: {
        organizationId, contextType: AttachmentContextType.CAMPAIGN, contextId: campaignId,
        status: { not: AttachmentStatus.DELETED },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true, originalName: true, contentType: true, sizeBytes: true,
        status: true, scanStatus: true, createdAt: true,
      },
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
    if (claim.count !== 1) {
      throw new NotFoundException('Attachment is already being processed or is no longer available.');
    }

    try {
      const bytes = await this.storage.downloadObject(attachment.objectKey);
      if (bytes.length !== attachment.sizeBytes || !matchesFileSignature(bytes, attachment.contentType)) {
        await this.storage.deleteObject(attachment.objectKey);
        const rejected = await this.prisma.attachment.updateMany({
          where: { id, organizationId, status: AttachmentStatus.SCANNING },
          data: { status: AttachmentStatus.REJECTED, scanStatus: 'INVALID_FILE' },
        });
        if (rejected.count === 1) {
          await this.prisma.auditLog.create({
            data: {
              organizationId, actorUserId: userId, action: AuditAction.UPDATE,
              entityType: 'Attachment', entityId: id,
              oldValue: { status: AttachmentStatus.SCANNING },
              newValue: { status: AttachmentStatus.REJECTED, scanStatus: 'INVALID_FILE' },
              reason: 'Attachment rejected because its file signature did not match the declared type.',
            },
          });
        }
        return {
          id, fileName: attachment.originalName, status: AttachmentStatus.REJECTED,
          note: 'The file content did not match its declared file type and was removed.',
        };
      }

      const checksumSha256 = createHash('sha256').update(bytes).digest('hex');
      const scan = await this.scanner.scan(bytes, attachment.originalName, attachment.contentType);

      if (scan === 'UNAVAILABLE') {
        await this.prisma.attachment.updateMany({
          where: { id, organizationId, status: AttachmentStatus.SCANNING },
          data: { status: AttachmentStatus.PENDING_SCAN, scanStatus: 'UNAVAILABLE', checksumSha256 },
        });
        return {
          id, fileName: attachment.originalName, contentType: attachment.contentType,
          sizeBytes: attachment.sizeBytes, status: AttachmentStatus.PENDING_SCAN,
          note: 'Upload verified. The file remains quarantined until the malware scanner is configured.',
        };
      }

      if (scan === 'INFECTED') {
        await this.storage.deleteObject(attachment.objectKey);
        const rejected = await this.prisma.attachment.updateMany({
          where: { id, organizationId, status: AttachmentStatus.SCANNING },
          data: { status: AttachmentStatus.REJECTED, scanStatus: 'INFECTED', checksumSha256 },
        });
        if (rejected.count === 1) {
          await this.prisma.auditLog.create({
            data: {
              organizationId, actorUserId: userId, action: AuditAction.UPDATE,
              entityType: 'Attachment', entityId: id,
              oldValue: { status: AttachmentStatus.SCANNING },
              newValue: { status: AttachmentStatus.REJECTED, scanStatus: 'INFECTED' },
              reason: 'Attachment rejected by malware scanner and removed from private object storage.',
            },
          });
        }
        return {
          id, fileName: attachment.originalName, status: AttachmentStatus.REJECTED,
          note: 'The file was rejected by malware scanning and removed from object storage.',
        };
      }

      const promoted = await this.prisma.attachment.updateMany({
        where: { id, organizationId, status: AttachmentStatus.SCANNING },
        data: {
          status: AttachmentStatus.AVAILABLE, scanStatus: 'CLEAN',
          checksumSha256, verifiedAt: new Date(),
        },
      });
      if (promoted.count !== 1) {
        throw new NotFoundException('Attachment was deleted or changed while scanning; it was not made available.');
      }
      return {
        id, fileName: attachment.originalName, contentType: attachment.contentType,
        sizeBytes: attachment.sizeBytes, status: AttachmentStatus.AVAILABLE,
        note: 'Upload verified and malware scan passed.',
      };
    } catch (error) {
      await this.prisma.attachment.updateMany({
        where: { id, organizationId, status: AttachmentStatus.SCANNING },
        data: { status: AttachmentStatus.PENDING_SCAN, scanStatus: 'UNAVAILABLE' },
      });
      throw error;
    }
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
    const attachment = await this.prisma.attachment.findFirst({
      where: {
        id, organizationId, contextType: AttachmentContextType.CAMPAIGN,
        status: AttachmentStatus.AVAILABLE,
      },
    });
    if (!attachment?.contextId) throw new NotFoundException('Available attachment not found.');
    const campaign = await this.prisma.communicationCampaign.findFirst({
      where: { id: attachment.contextId, organizationId },
      select: { id: true },
    });
    if (!campaign) throw new NotFoundException('Available attachment not found.');
    return { downloadUrl: this.storage.sign('GET', attachment.objectKey, 180), expiresInSeconds: 180 };
  }

  async delete(id: string, organizationId: string, userId: string) {
    const attachment = await this.prisma.attachment.findFirst({
      where: { id, organizationId, contextType: AttachmentContextType.CAMPAIGN },
    });
    if (!attachment || !attachment.contextId) throw new NotFoundException('Attachment not found.');

    const editableCampaign = await this.prisma.communicationCampaign.findFirst({
      where: {
        id: attachment.contextId, organizationId,
        status: { in: ['DRAFT', 'REJECTED'] },
      },
      select: { id: true },
    });
    if (!editableCampaign) {
      throw new BadRequestException('Attachments can only be removed from an editable campaign draft.');
    }

    const claimed = await this.prisma.attachment.updateMany({
      where: {
        id, organizationId, contextType: AttachmentContextType.CAMPAIGN,
        status: { in: [AttachmentStatus.PENDING_UPLOAD, AttachmentStatus.PENDING_SCAN, AttachmentStatus.SCANNING, AttachmentStatus.AVAILABLE, AttachmentStatus.REJECTED] },
      },
      data: { status: AttachmentStatus.DELETED, deletedAt: new Date() },
    });
    if (claimed.count !== 1) throw new NotFoundException('Attachment is already deleted or unavailable.');

    // Mark unavailable before deleting the object. If storage is temporarily
    // unavailable, the object remains private and cannot be downloaded.
    await this.storage.deleteObject(attachment.objectKey);
    await this.prisma.auditLog.create({
      data: {
        organizationId, actorUserId: userId, action: AuditAction.DELETE,
        entityType: 'Attachment', entityId: id,
        oldValue: { status: attachment.status, fileName: attachment.originalName },
        newValue: { status: AttachmentStatus.DELETED },
        reason: 'Attachment deleted from private object storage.',
      },
    });
    return { success: true };
  }
}
