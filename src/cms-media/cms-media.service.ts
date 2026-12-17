import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash, randomUUID } from 'node:crypto';
import { CmsMediaKind, CmsMediaStatus, Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CmsMediaStorageService } from './cms-media-storage.service';

const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/avif']);
const VIDEO_TYPES = new Set(['video/mp4', 'video/webm']);

export type CreateCmsMediaDto = {
  fileName: string;
  contentType: string;
  sizeBytes: number;
  altText?: string;
  caption?: string;
  credit?: string;
  width?: number;
  height?: number;
  durationSeconds?: number;
  tags?: string[];
  licenseName?: string;
  rightsHolder?: string;
  licenseExpiresAt?: string;
};

export type UpdateCmsMediaDto = {
  altText?: string | null;
  caption?: string | null;
  credit?: string | null;
  tags?: string[];
  licenseName?: string | null;
  rightsHolder?: string | null;
  licenseExpiresAt?: string | null;
};

export type ListCmsMediaQuery = {
  search?: string;
  status?: string;
  kind?: string;
  tag?: string;
  sort?: string;
  page?: string;
  pageSize?: string;
};

function safeFileName(value: string) {
  return value.normalize('NFKC').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100) || 'media';
}

function matchesMediaSignature(bytes: Buffer, type: string) {
  if (type === 'image/jpeg') return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (type === 'image/png') return bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (type === 'image/webp') return bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
  if (type === 'image/avif') return bytes.length >= 12 && bytes.toString('ascii', 4, 8) === 'ftyp' &&
    ['avif', 'avis'].includes(bytes.toString('ascii', 8, 12));
  if (type === 'video/mp4') return bytes.length >= 12 && bytes.toString('ascii', 4, 8) === 'ftyp';
  if (type === 'video/webm') return bytes.length >= 4 && bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
  return false;
}

function normalizeTags(tags: string[] | undefined) {
  if (tags === undefined) return undefined;
  if (!Array.isArray(tags) || tags.length > 20) throw new BadRequestException('Use no more than 20 media tags.');
  const normalized = [...new Set(tags.map(tag => String(tag).trim().toLowerCase()).filter(Boolean))];
  if (normalized.some(tag => tag.length > 40)) throw new BadRequestException('Each media tag must be 40 characters or fewer.');
  return normalized;
}

@Injectable()
export class CmsMediaService {
  constructor(private readonly prisma: PrismaService, private readonly storage: CmsMediaStorageService) {}

  async list(organizationId: string, query: ListCmsMediaQuery = {}) {
    const search = query.search?.trim();
    if (search && search.length > 120) throw new BadRequestException('Media search must be 120 characters or fewer.');
    const status = query.status as CmsMediaStatus | undefined;
    const kind = query.kind as CmsMediaKind | undefined;
    if (status && !Object.values(CmsMediaStatus).includes(status)) throw new BadRequestException('Invalid media status filter.');
    if (kind && !Object.values(CmsMediaKind).includes(kind)) throw new BadRequestException('Invalid media type filter.');
    const page = Math.max(1, Math.min(100000, Number.parseInt(query.page || '1', 10) || 1));
    const pageSize = Math.max(1, Math.min(60, Number.parseInt(query.pageSize || '24', 10) || 24));
    const where: Prisma.CmsMediaAssetWhereInput = {
      organizationId,
      ...(status ? { status } : { status: { not: CmsMediaStatus.ARCHIVED } }),
      ...(kind ? { kind } : {}),
      ...(query.tag?.trim() ? { tags: { has: query.tag.trim().toLowerCase() } } : {}),
      ...(search ? { OR: [
        { fileName: { contains: search, mode: 'insensitive' } },
        { altText: { contains: search, mode: 'insensitive' } },
        { caption: { contains: search, mode: 'insensitive' } },
        { credit: { contains: search, mode: 'insensitive' } },
        { tags: { has: search.toLowerCase() } },
      ] } : {}),
    };
    const orderBy: Prisma.CmsMediaAssetOrderByWithRelationInput =
      query.sort === 'oldest' ? { createdAt: 'asc' } :
      query.sort === 'name' ? { fileName: 'asc' } :
      query.sort === 'largest' ? { sizeBytes: 'desc' } : { createdAt: 'desc' };
    const [items, total] = await Promise.all([
      this.prisma.cmsMediaAsset.findMany({
        where, orderBy, skip: (page - 1) * pageSize, take: pageSize,
        select: {
          id: true, fileName: true, contentType: true, kind: true, sizeBytes: true,
          altText: true, caption: true, credit: true, width: true, height: true,
          durationSeconds: true, tags: true, licenseName: true, rightsHolder: true, licenseExpiresAt: true, status: true, publicUrl: true,
          createdAt: true, updatedAt: true, publishedAt: true,
        },
      }),
      this.prisma.cmsMediaAsset.count({ where }),
    ]);
    return { items, total, page, pageSize, pageCount: Math.ceil(total / pageSize) };
  }

  async createUploadIntent(organizationId: string, userId: string, dto: CreateCmsMediaDto) {
    const contentType = dto.contentType?.split(';')[0].trim().toLowerCase();
    const kind = contentType && VIDEO_TYPES.has(contentType) ? CmsMediaKind.VIDEO :
      contentType && IMAGE_TYPES.has(contentType) ? CmsMediaKind.IMAGE : null;
    if (!kind) throw new BadRequestException('Use JPEG, PNG, WebP or AVIF images, or MP4 and WebM videos.');
    const maxBytes = kind === CmsMediaKind.VIDEO ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
    if (!Number.isInteger(dto.sizeBytes) || dto.sizeBytes <= 0 || dto.sizeBytes > maxBytes) {
      throw new BadRequestException(kind === CmsMediaKind.VIDEO ? 'Videos must be between 1 byte and 100 MB.' : 'Images must be between 1 byte and 12 MB.');
    }
    if (!dto.fileName?.trim() || dto.fileName.length > 255) throw new BadRequestException('A valid media filename is required.');
    for (const [name, value] of [['width', dto.width], ['height', dto.height]] as const) {
      if (value !== undefined && (!Number.isInteger(value) || value < 1 || value > 12000)) {
        throw new BadRequestException(name + ' must be an integer between 1 and 12000.');
      }
    }
    if (dto.durationSeconds !== undefined && (!Number.isInteger(dto.durationSeconds) || dto.durationSeconds < 1 || dto.durationSeconds > 3600)) {
      throw new BadRequestException('Video duration must be between 1 second and 60 minutes.');
    }
    if (kind === CmsMediaKind.IMAGE && dto.durationSeconds !== undefined) throw new BadRequestException('Image assets cannot have a video duration.');
    const tags = normalizeTags(dto.tags);
    if (dto.licenseExpiresAt && Number.isNaN(new Date(dto.licenseExpiresAt).getTime())) throw new BadRequestException('Enter a valid license expiry date.');
    const id = randomUUID();
    const fileName = safeFileName(dto.fileName);
    const stagingObjectKey = 'cms-media/' + organizationId + '/' + id + '/' + fileName;
    await this.storage.ensureStagingCors();
    const uploadUrl = this.storage.uploadUrl(this.storage.stagingBucket(), stagingObjectKey);
    const asset = await this.prisma.cmsMediaAsset.create({
      data: {
        id, organizationId, uploadedByUserId: userId, fileName: dto.fileName.trim(),
        contentType, kind, sizeBytes: dto.sizeBytes, stagingObjectKey,
        altText: dto.altText?.trim() || null, caption: dto.caption?.trim() || null,
        credit: dto.credit?.trim() || null, width: dto.width ?? null, height: dto.height ?? null,
        durationSeconds: dto.durationSeconds ?? null, tags: tags ?? [],
        licenseName: dto.licenseName?.trim() || null, rightsHolder: dto.rightsHolder?.trim() || null,
        licenseExpiresAt: dto.licenseExpiresAt ? new Date(dto.licenseExpiresAt) : null,
        status: CmsMediaStatus.PENDING_UPLOAD,
      },
      select: { id: true, fileName: true, contentType: true, kind: true, sizeBytes: true, status: true },
    });
    return { asset, uploadUrl, method: 'PUT', expiresInSeconds: 300, requiredHeaders: { 'Content-Type': contentType } };
  }

  async completeUpload(organizationId: string, userId: string, id: string) {
    const asset = await this.prisma.cmsMediaAsset.findFirst({
      where: { id, organizationId, uploadedByUserId: userId, status: CmsMediaStatus.PENDING_UPLOAD },
    });
    if (!asset) throw new NotFoundException('Pending CMS media upload not found.');
    const maxBytes = asset.kind === CmsMediaKind.VIDEO ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
    try {
      await this.storage.verifyUpload(this.storage.stagingBucket(), asset.stagingObjectKey, asset.sizeBytes, asset.contentType);
      const bytes = await this.storage.read(this.storage.stagingBucket(), asset.stagingObjectKey, maxBytes);
      if (bytes.length !== asset.sizeBytes || !matchesMediaSignature(bytes, asset.contentType)) {
        await this.storage.delete(this.storage.stagingBucket(), asset.stagingObjectKey);
        await this.prisma.cmsMediaAsset.update({ where: { id }, data: { status: CmsMediaStatus.REJECTED } });
        throw new BadRequestException('The uploaded file content does not match its declared media type.');
      }
      return this.prisma.cmsMediaAsset.update({
        where: { id },
        data: { status: CmsMediaStatus.DRAFT, checksumSha256: createHash('sha256').update(bytes).digest('hex'), verifiedAt: new Date() },
        select: {
          id: true, fileName: true, contentType: true, kind: true, sizeBytes: true,
          altText: true, caption: true, credit: true, width: true, height: true,
          durationSeconds: true, tags: true, licenseName: true, rightsHolder: true, licenseExpiresAt: true, status: true,
        },
      });
    } catch (error) {
      if (error instanceof BadRequestException) throw error;
      throw new ConflictException('The upload could not be verified. Please retry completion or upload the media again.');
    }
  }

  async update(organizationId: string, id: string, dto: UpdateCmsMediaDto) {
    const asset = await this.prisma.cmsMediaAsset.findFirst({ where: { id, organizationId } });
    if (!asset || asset.status === CmsMediaStatus.ARCHIVED) throw new NotFoundException('CMS media asset not found.');
    if (asset.status === CmsMediaStatus.PENDING_UPLOAD) throw new ConflictException('Complete the upload before editing media details.');
    const tags = normalizeTags(dto.tags);
    const data: Prisma.CmsMediaAssetUpdateInput = {
      ...(dto.altText !== undefined ? { altText: dto.altText?.trim() || null } : {}),
      ...(dto.caption !== undefined ? { caption: dto.caption?.trim() || null } : {}),
      ...(dto.credit !== undefined ? { credit: dto.credit?.trim() || null } : {}),
      ...(tags !== undefined ? { tags } : {}),
      ...(dto.licenseName !== undefined ? { licenseName: dto.licenseName?.trim() || null } : {}),
      ...(dto.rightsHolder !== undefined ? { rightsHolder: dto.rightsHolder?.trim() || null } : {}),
      ...(dto.licenseExpiresAt !== undefined ? { licenseExpiresAt: dto.licenseExpiresAt ? new Date(dto.licenseExpiresAt) : null } : {}),
    };
    if (dto.licenseExpiresAt && Number.isNaN(new Date(dto.licenseExpiresAt).getTime())) throw new BadRequestException('Enter a valid license expiry date.');
    if (Object.keys(data).length === 0) throw new BadRequestException('At least one media field must be supplied.');
    return this.prisma.cmsMediaAsset.update({
      where: { id }, data,
      select: {
        id: true, fileName: true, contentType: true, kind: true, sizeBytes: true,
        altText: true, caption: true, credit: true, width: true, height: true,
        durationSeconds: true, tags: true, licenseName: true, rightsHolder: true, licenseExpiresAt: true, status: true, publicUrl: true, updatedAt: true,
      },
    });
  }

  async publish(organizationId: string, userId: string, id: string) {
    const asset = await this.prisma.cmsMediaAsset.findFirst({ where: { id, organizationId } });
    if (!asset) throw new NotFoundException('CMS media asset not found.');
    if (asset.status === CmsMediaStatus.PUBLISHED && asset.publicUrl) return asset;
    if (asset.status !== CmsMediaStatus.DRAFT) throw new ConflictException('Only verified draft media can be published.');
    const maxBytes = asset.kind === CmsMediaKind.VIDEO ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
    const folder = asset.kind === CmsMediaKind.VIDEO ? 'videos' : 'images';
    const publicObjectKey = folder + '/' + organizationId + '/' + id + '/' + safeFileName(asset.fileName);
    const publicUrl = await this.storage.promoteToPublic(asset.stagingObjectKey, publicObjectKey, asset.contentType, maxBytes);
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
        newValue: { status: CmsMediaStatus.PUBLISHED, kind: asset.kind, publicUrl },
      },
    });
    return published;
  }

  async usage(organizationId: string, id: string) {
    const asset = await this.prisma.cmsMediaAsset.findFirst({
      where: { id, organizationId },
      select: { id: true, publicUrl: true, fileName: true, status: true },
    });
    if (!asset) throw new NotFoundException('CMS media asset not found.');
    if (!asset.publicUrl) return { assetId: id, total: 0, references: [] };
    const references = await this.prisma.$queryRaw<Array<{
      contentType: string; contentId: string; title: string; slug: string | null;
    }>>`
      SELECT 'PAGE' AS "contentType", p.id AS "contentId", p.title, p."publishedSlug" AS slug
      FROM "CmsPage" p
      WHERE p."organizationId" = ${organizationId}
        AND p.status = 'PUBLISHED'
        AND (p."heroImageUrl" = ${asset.publicUrl} OR p.sections::text LIKE '%' || ${asset.publicUrl} || '%')
      UNION ALL
      SELECT 'ARTICLE' AS "contentType", a.id AS "contentId", a.title, a."publishedSlug" AS slug
      FROM "CmsArticle" a
      WHERE a."organizationId" = ${organizationId}
        AND a.status = 'PUBLISHED'
        AND (a."coverImageUrl" = ${asset.publicUrl} OR a.body::text LIKE '%' || ${asset.publicUrl} || '%')
      ORDER BY "contentType", title
    `;
    return { assetId: id, total: references.length, references };
  }

  async archive(organizationId: string, userId: string, id: string) {
    const asset = await this.prisma.cmsMediaAsset.findFirst({ where: { id, organizationId } });
    if (!asset || asset.status === CmsMediaStatus.ARCHIVED) throw new NotFoundException('CMS media asset not found.');
    const archived = await this.prisma.cmsMediaAsset.update({
      where: { id }, data: { status: CmsMediaStatus.ARCHIVED, archivedAt: new Date(), publicUrl: null },
    });
    // Keep published media objects available: existing published content may still reference their immutable URLs.
    if (asset.status !== CmsMediaStatus.PUBLISHED) {
      await this.storage.delete(this.storage.stagingBucket(), asset.stagingObjectKey).catch(() => undefined);
    }
    await this.prisma.auditLog.create({
      data: {
        organizationId, actorUserId: userId, action: 'DELETE',
        entityType: 'CmsMediaAsset', entityId: id,
        oldValue: { status: asset.status, fileName: asset.fileName, kind: asset.kind },
        newValue: { status: CmsMediaStatus.ARCHIVED },
      },
    });
    return { id: archived.id, status: archived.status };
  }
}
