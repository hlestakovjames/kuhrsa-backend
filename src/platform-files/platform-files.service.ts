import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { PlatformFileAccess, PlatformFileStatus } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CmsMediaStorageService } from '../cms-media/cms-media-storage.service';

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const ALLOWED_FILES = new Map([
  ['application/pdf', '.pdf'],
  ['text/plain', '.txt'],
  ['text/csv', '.csv'],
]);

export type CreatePlatformFileDto = {
  fileName: string;
  contentType: string;
  sizeBytes: number;
  access?: 'ORGANIZATION' | 'RESTRICTED';
  purpose?: string;
};

function safeFileName(value: string) {
  return value.normalize('NFKC').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'document';
}

function matchesFileSignature(bytes: Buffer, type: string) {
  if (type === 'application/pdf') {
    const head = bytes.subarray(0, 8).toString('ascii');
    const tail = bytes.subarray(Math.max(0, bytes.length - 2048)).toString('latin1');
    return head.startsWith('%PDF-') && tail.includes('%%EOF');
  }
  if (type === 'text/plain' || type === 'text/csv') {
    if (bytes.includes(0)) return false;
    const decoded = bytes.toString('utf8');
    return Buffer.from(decoded, 'utf8').equals(bytes);
  }
  return false;
}

@Injectable()
export class PlatformFilesService {
  constructor(private readonly prisma: PrismaService, private readonly storage: CmsMediaStorageService) {}

  async list(organizationId: string, userId: string, canManage: boolean) {
    return this.prisma.platformFileAsset.findMany({
      where: {
        organizationId,
        status: PlatformFileStatus.READY,
        ...(canManage ? {} : { OR: [{ access: PlatformFileAccess.ORGANIZATION }, { uploadedByUserId: userId }] }),
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true, fileName: true, contentType: true, sizeBytes: true, access: true,
        purpose: true, status: true, createdAt: true, updatedAt: true,
        uploadedByUserId: true,
      },
    });
  }

  async createUploadIntent(organizationId: string, userId: string, dto: CreatePlatformFileDto) {
    const contentType = dto.contentType?.split(';')[0].trim().toLowerCase();
    const expectedExtension = contentType ? ALLOWED_FILES.get(contentType) : undefined;
    const suppliedExtension = dto.fileName?.toLowerCase().match(/\.[a-z0-9]+$/)?.[0];
    if (!expectedExtension || suppliedExtension !== expectedExtension) {
      throw new BadRequestException('Only matching PDF, TXT and CSV files are accepted in this release.');
    }
    if (!Number.isInteger(dto.sizeBytes) || dto.sizeBytes <= 0 || dto.sizeBytes > MAX_FILE_BYTES) {
      throw new BadRequestException('Files must be between 1 byte and 20 MB.');
    }
    if (!dto.fileName?.trim() || dto.fileName.length > 255) {
      throw new BadRequestException('A valid filename is required.');
    }
    if (dto.purpose && dto.purpose.length > 120) {
      throw new BadRequestException('Purpose must be 120 characters or fewer.');
    }

    const id = randomUUID();
    const objectKey = 'platform-files/' + organizationId + '/' + id + '/' + safeFileName(dto.fileName);
    await this.storage.ensurePrivateFilesCors();
    const uploadUrl = this.storage.uploadUrl(this.storage.privateFilesBucketName(), objectKey);
    const asset = await this.prisma.platformFileAsset.create({
      data: {
        id, organizationId, uploadedByUserId: userId,
        fileName: dto.fileName.trim(), contentType, sizeBytes: dto.sizeBytes,
        objectKey, access: dto.access === 'ORGANIZATION' ? PlatformFileAccess.ORGANIZATION : PlatformFileAccess.RESTRICTED,
        purpose: dto.purpose?.trim() || null, status: PlatformFileStatus.PENDING_UPLOAD,
      },
      select: { id: true, fileName: true, contentType: true, sizeBytes: true, access: true, status: true },
    });
    return { asset, uploadUrl, method: 'PUT', expiresInSeconds: 300, requiredHeaders: { 'Content-Type': contentType } };
  }

  async completeUpload(organizationId: string, userId: string, id: string) {
    const asset = await this.prisma.platformFileAsset.findFirst({
      where: { id, organizationId, uploadedByUserId: userId, status: PlatformFileStatus.PENDING_UPLOAD },
    });
    if (!asset) throw new NotFoundException('Pending file upload not found.');
    try {
      await this.storage.verifyUpload(this.storage.privateFilesBucketName(), asset.objectKey, asset.sizeBytes, asset.contentType);
      const bytes = await this.storage.read(this.storage.privateFilesBucketName(), asset.objectKey, MAX_FILE_BYTES);
      if (bytes.length !== asset.sizeBytes || !matchesFileSignature(bytes, asset.contentType)) {
        await this.storage.delete(this.storage.privateFilesBucketName(), asset.objectKey);
        await this.prisma.platformFileAsset.update({ where: { id }, data: { status: PlatformFileStatus.REJECTED } });
        throw new BadRequestException('The uploaded content does not match the permitted file format.');
      }
      const ready = await this.prisma.platformFileAsset.update({
        where: { id },
        data: { status: PlatformFileStatus.READY, checksumSha256: createHash('sha256').update(bytes).digest('hex'), verifiedAt: new Date() },
        select: { id: true, fileName: true, contentType: true, sizeBytes: true, access: true, purpose: true, status: true, createdAt: true },
      });
      await this.prisma.auditLog.create({
        data: {
          organizationId, actorUserId: userId, action: 'OTHER',
          entityType: 'PlatformFileAsset', entityId: id,
          newValue: { action: 'UPLOAD_VERIFIED', fileName: asset.fileName, contentType: asset.contentType, sizeBytes: asset.sizeBytes, access: asset.access },
        },
      });
      return ready;
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new ConflictException('The file upload could not be verified. Please retry completion or upload the file again.');
    }
  }

  async download(organizationId: string, userId: string, id: string, canManage: boolean, isSystemOwner: boolean) {
    const asset = await this.prisma.platformFileAsset.findFirst({
      where: { id, organizationId, status: PlatformFileStatus.READY },
    });
    if (!asset) throw new NotFoundException('File not found.');
    if (asset.access === PlatformFileAccess.RESTRICTED && asset.uploadedByUserId !== userId && !canManage && !isSystemOwner) {
      throw new ForbiddenException('You do not have access to this restricted file.');
    }
    const downloadUrl = this.storage.sign('GET', this.storage.privateFilesBucketName(), asset.objectKey, 120);
    await this.prisma.auditLog.create({
      data: {
        organizationId, actorUserId: userId, action: 'OTHER',
        entityType: 'PlatformFileAsset', entityId: id,
        newValue: { action: 'DOWNLOAD_LINK_ISSUED', fileName: asset.fileName },
      },
    });
    return { downloadUrl, expiresInSeconds: 120, fileName: asset.fileName, contentType: asset.contentType, sizeBytes: asset.sizeBytes };
  }

  async archive(organizationId: string, userId: string, id: string) {
    const asset = await this.prisma.platformFileAsset.findFirst({ where: { id, organizationId } });
    if (!asset || asset.status === PlatformFileStatus.ARCHIVED) throw new NotFoundException('File not found.');
    const archived = await this.prisma.platformFileAsset.update({
      where: { id }, data: { status: PlatformFileStatus.ARCHIVED, archivedAt: new Date() },
      select: { id: true, status: true },
    });
    await this.prisma.auditLog.create({
      data: {
        organizationId, actorUserId: userId, action: 'DELETE',
        entityType: 'PlatformFileAsset', entityId: id,
        oldValue: { status: asset.status, fileName: asset.fileName },
        newValue: { status: PlatformFileStatus.ARCHIVED },
      },
    });
    return archived;
  }
}
