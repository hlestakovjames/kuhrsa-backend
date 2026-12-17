import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { CmsMediaStatus, Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CmsMediaStorageService } from './cms-media-storage.service';

const MAX_FILE_BYTES = 12 * 1024 * 1024;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);

export type CreateCmsMediaDto = {
  fileName: string;
  contentType: string;
  sizeBytes: number;
  altText?: string;
  caption?: string;
  credit?: string;
  width?: number;
  height?: number;
};

export type UpdateCmsMediaDto = {
  altText?: string | null;
  caption?: string | null;
  credit?: string | null;
};

function safeFileName(value: string) {
  return value.normalize('NFKC').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100) || 'image';
}

function matchesImageSignature(bytes: Buffer, type: string) {
  if (type === 'image/jpeg') return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (type === 'image/png') return bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (type === 'image/webp') return bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  if (type === 'image/avif') return bytes.length >= 12 && bytes.toString('ascii', 4, 8) === 'ftyp' &&
    ['avif', 'avis'].includes(bytes.toString('ascii', 8, 12));
  return false;
}

@Injectable()
export class CmsMediaService {
  constructor(private readonly prisma: PrismaService, private readonly storage: CmsMediaStorageService) {}

  async list(organizationId: string) {
    return this.prisma.cmsMediaAsset.findMany({
      where: { organizationId, status: { not: CmsMediaStatus.ARCHIVED } },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true, fileName: true, contentType: true, sizeBytes: true,
        altText: true, caption: true, credit: true, width: true, height: true,
        status: true, publicUrl: true, createdAt: true, updatedAt: true, publishedAt: true,
      },
    });
  }

  async createUploadIntent(organizationId: string, userId: string, dto: CreateCmsMediaDto) {
    const contentType = dto.contentType?.split(';')[0].trim().toLowerCase();
    if (!contentType || !ALLOWED_TYPES.has(contentType)) {
      throw new BadRequestException('Only JPEG, PNG, WebP and AVIF images are accepted.');
    }
    if (!Number.isInteger(dto.sizeBytes) || dto.sizeBytes <= 0 || dto.sizeBytes > MAX_FILE_BYTES) {
      throw new BadRequestException('Images must be between 1 byte and 12 MB.');
    }
    if (!dto.fileName?.trim() || dto.fileName.length > 255) {
      throw new BadRequestException('A valid image filename is required.');
    }
    for (const [name, value] of [['width', dto.width], ['height', dto.height]] as const) {
      if (value !== undefined && (!Number.isInteger(value) || value < 1 || value > 12000)) {
        throw new BadRequestException(name + ' must be an integer between 1 and 12000.');
      }
    }

    const id = randomUUID();
    const fileName = safeFileName(dto.fileName);
    const stagingObjectKey = 'cms-media/' + organizationId + '/' + id + '/' + fileName;
    await this.storage.ensureStagingCors();
    const uploadUrl = this.storage.uploadUrl(this.storage.stagingBucket(), stagingObjectKey);
    const asset = await this.prisma.cmsMediaAsset.create({
      data: {
        id, organizationId, uploadedByUserId: userId, fileName: dto.fileName.trim(),
        contentType, sizeBytes: dto.sizeBytes, stagingObjectKey,
        altText: dto.altText?.trim() || null, caption: dto.caption?.trim() || null,
        credit: dto.credit?.trim() || null, width: dto.width ?? null, height: dto.height ?? null,
        status: CmsMediaStatus.PENDING_UPLOAD,
      },
      select: { id: true, fileName: true, contentType: true, sizeBytes: true, status: true },
    });
    return { asset, uploadUrl, method: 'PUT', expiresInSeconds: 300, requiredHeaders: { 'Content-Type': contentType } };
  }

  async completeUpload(organizationId: string, userId: string, id: string) {
    const asset = await this.prisma.cmsMediaAsset.findFirst({
      where: { id, organizationId, uploadedByUserId: userId, status: CmsMediaStatus.PENDING_UPLOAD },
    });
    if (!asset) throw new NotFoundException('Pending CMS media upload not found.');
    try {
      await this.storage.verifyUpload(this.storage.stagingBucket(), asset.stagingObjectKey, asset.sizeBytes, asset.contentType);
      const bytes = await this.storage.read(this.storage.stagingBucket(), asset.stagingObjectKey);
      if (bytes.length !== asset.sizeBytes || !matchesImageSignature(bytes, asset.contentType)) {
        await this.storage.delete(this.storage.stagingBucket(), asset.stagingObjectKey);
        await this.prisma.cmsMediaAsset.update({ where: { id }, data: { status: CmsMediaStatus.REJECTED } });
        throw new BadRequestException('The uploaded file content does not match its declared image type.');
      }
      return this.prisma.cmsMediaAsset.update({
        where: { id },
        data: { status: CmsMediaStatus.DRAFT, checksumSha256: createHash('sha256').update(bytes).digest('hex'), verifiedAt: new Date() },
        select: {
          id: true, fileName: true, contentType: true, sizeBytes: true,
          altText: true, caption: true, credit: true, width: true, height: true, status: true,
        },
      });
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new ConflictException('The upload could not be verified. Please retry completion or upload the image again.');
    }
  }

  async update(organizationId: string, id: string, dto: UpdateCmsMediaDto) {
    const asset = await this.prisma.cmsMediaAsset.findFirst({ where: { id, organizationId } });
    if (!asset || asset.status === CmsMediaStatus.ARCHIVED) throw new NotFoundException('CMS media asset not found.');
    if (asset.status === CmsMediaStatus.PENDING_UPLOAD) throw new ConflictException('Complete the upload before editing media details.');
    const data: Prisma.CmsMediaAssetUpdateInput = {
      ...(dto.altText !== undefined ? { altText: dto.altText?.trim() || null } : {}),
      ...(dto.caption !== undefined ? { caption: dto.caption?.trim() || null } : {}),
      ...(dto.credit !== undefined ? { credit: dto.credit?.trim() || null } : {}),
    };
    if (Object.keys(data).length === 0) throw new BadRequestException('At least one media field must be supplied.');
    return this.prisma.cmsMediaAsset.update({
      where: { id }, data,
      select: {
        id: true, fileName: true, contentType: true, sizeBytes: true,
        altText: true, caption: true, credit: true, width: true, height: true,
        status: true, publicUrl: true, updatedAt: true,
      },
    });
  }

  async publish(organizationId: string, userId: string, id: string) {
    const asset = await this.prisma.cmsMediaAsset.findFirst({ where: { id, organizationId } });
    if (!asset) throw new NotFoundException('CMS media asset not found.');
    if (asset.status === CmsMediaStatus.PUBLISHED && asset.publicUrl) return asset;
    if (asset.status !== CmsMediaStatus.DRAFT) throw new ConflictException('Only verified draft media can be published.');
    const publicObjectKey = 'images/' + organizationId + '/' + id + '/' + safeFileName(asset.fileName);
    const publicUrl = await this.storage.promoteToPublic(asset.stagingObjectKey, publicObjectKey, asset.contentType);
    let published;
    try {
      published = await this.prisma.cmsMediaAsset.update({
        where: { id },
        data: { status: CmsMediaStatus.PUBLISHED, publicObjectKey, publicUrl, publishedAt: new Date() },
      });
    } catch (error) {
      await this.storage.delete(this.storage.publicBucket(), publicObjectKey).catch(() => undefined);
      throw error;
    }
    await this.storage.delete(this.storage.stagingBucket(), asset.stagingObjectKey).catch(() => undefined);
    await this.prisma.auditLog.create({
      data: {
        organizationId, actorUserId: userId, action: 'OTHER',
        entityType: 'CmsMediaAsset', entityId: id,
        newValue: { status: CmsMediaStatus.PUBLISHED, publicUrl },
      },
    });
    return published;
  }

  async archive(organizationId: string, userId: string, id: string) {
    const asset = await this.prisma.cmsMediaAsset.findFirst({ where: { id, organizationId } });
    if (!asset || asset.status === CmsMediaStatus.ARCHIVED) throw new NotFoundException('CMS media asset not found.');
    const archived = await this.prisma.cmsMediaAsset.update({
      where: { id }, data: { status: CmsMediaStatus.ARCHIVED, archivedAt: new Date(), publicUrl: null },
    });
    // Keep already-published public objects available: published page revisions may still reference these immutable URLs.
    if (asset.status !== CmsMediaStatus.PUBLISHED) {
      await this.storage.delete(this.storage.stagingBucket(), asset.stagingObjectKey).catch(() => undefined);
    }
    await this.prisma.auditLog.create({
      data: {
        organizationId, actorUserId: userId, action: 'DELETE',
        entityType: 'CmsMediaAsset', entityId: id,
        oldValue: { status: asset.status, fileName: asset.fileName },
        newValue: { status: CmsMediaStatus.ARCHIVED },
      },
    });
    return { id: archived.id, status: archived.status };
  }
}
