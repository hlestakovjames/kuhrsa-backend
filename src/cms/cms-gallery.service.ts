import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { CmsGalleryStatus, CmsMediaKind, CmsMediaStatus, Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCmsGalleryDto } from './dto/create-cms-gallery.dto';
import { UpdateCmsGalleryDto } from './dto/update-cms-gallery.dto';

@Injectable()
export class CmsGalleryService {
  constructor(private readonly prisma: PrismaService) {}

  list(organizationId: string) {
    return this.prisma.cmsGalleryCollection.findMany({
      where: { organizationId },
      select: {
        id: true, title: true, slug: true, description: true, category: true,
        featured: true, status: true, updatedAt: true, publishedAt: true,
        coverMedia: { select: { id: true, publicUrl: true, altText: true, fileName: true } },
        _count: { select: { items: true, revisions: true } },
      },
      orderBy: [{ featured: 'desc' }, { updatedAt: 'desc' }, { title: 'asc' }],
    });
  }

  async get(organizationId: string, galleryId: string) {
    const gallery = await this.prisma.cmsGalleryCollection.findFirst({
      where: { id: galleryId, organizationId },
      include: {
        coverMedia: { select: { id: true, publicUrl: true, altText: true, fileName: true } },
        items: {
          orderBy: { position: 'asc' },
          include: { mediaAsset: { select: { id: true, fileName: true, kind: true, contentType: true, publicUrl: true, width: true, height: true, durationSeconds: true, altText: true } } },
        },
        revisions: { orderBy: { revisionNumber: 'desc' }, take: 20 },
        reviews: { orderBy: { createdAt: 'desc' }, take: 20 },
      },
    });
    if (!gallery) throw new NotFoundException('Gallery not found.');
    return gallery;
  }

  async create(organizationId: string, actorUserId: string, dto: CreateCmsGalleryDto) {
    const slug = this.normalizeSlug(dto.slug);
    const items = this.normalizeItems(dto.items);
    const assets = await this.validateAssets(organizationId, items.map(item => item.mediaAssetId), dto.coverMediaAssetId);
    const assetMap = new Map(assets.map(asset => [asset.id, asset]));
    const snapshot = items.map(item => ({
      mediaAssetId: item.mediaAssetId,
      fileName: assetMap.get(item.mediaAssetId)!.fileName,
      kind: assetMap.get(item.mediaAssetId)!.kind,
      publicUrl: assetMap.get(item.mediaAssetId)!.publicUrl,
      caption: item.caption,
      altText: item.altText || assetMap.get(item.mediaAssetId)!.altText,
    })) as Prisma.InputJsonValue;

    try {
      return await this.prisma.$transaction(async tx => {
        const gallery = await tx.cmsGalleryCollection.create({
          data: {
            organizationId, slug, title: dto.title.trim(),
            description: dto.description?.trim() || null,
            category: dto.category?.trim() || null,
            coverMediaAssetId: dto.coverMediaAssetId || null,
            featured: dto.featured ?? false,
            createdByUserId: actorUserId, updatedByUserId: actorUserId,
          },
        });
        if (items.length) await tx.cmsGalleryItem.createMany({
          data: items.map((item, position) => ({ galleryId: gallery.id, mediaAssetId: item.mediaAssetId, position, caption: item.caption, altText: item.altText })),
        });
        await tx.cmsGalleryRevision.create({
          data: {
            galleryId: gallery.id, revisionNumber: 1, title: gallery.title, slug: gallery.slug,
            description: gallery.description, category: gallery.category,
            coverMediaAssetId: gallery.coverMediaAssetId, featured: gallery.featured,
            items: snapshot, createdByUserId: actorUserId,
            changeNote: dto.changeNote?.trim() || 'Initial draft',
          },
        });
        await tx.auditLog.create({
          data: {
            organizationId, actorUserId, action: 'CREATE', entityType: 'CmsGalleryCollection',
            entityId: gallery.id,
            newValue: { title: gallery.title, slug: gallery.slug, itemCount: items.length, status: gallery.status },
          },
        });
        return gallery;
      });
    } catch (error) { this.rethrowUniqueConflict(error); }
  }

  async update(organizationId: string, actorUserId: string, galleryId: string, dto: UpdateCmsGalleryDto) {
    const hasChanges = dto.slug !== undefined || dto.title !== undefined || dto.description !== undefined ||
      dto.category !== undefined || dto.coverMediaAssetId !== undefined || dto.featured !== undefined || dto.items !== undefined;
    if (!hasChanges) throw new BadRequestException('At least one gallery field must be supplied.');
    const slug = dto.slug === undefined ? undefined : this.normalizeSlug(dto.slug);
    const items = dto.items === undefined ? undefined : this.normalizeItems(dto.items);
    const existing = await this.prisma.cmsGalleryCollection.findFirst({ where: { id: galleryId, organizationId } });
    if (!existing) throw new NotFoundException('Gallery not found.');
    if (existing.status === CmsGalleryStatus.ARCHIVED) throw new ConflictException('Archived galleries cannot be edited.');

    const effectiveCover = dto.coverMediaAssetId === undefined ? existing.coverMediaAssetId : dto.coverMediaAssetId;
    const assetIds = items?.map(item => item.mediaAssetId) ?? [];
    const assets = await this.validateAssets(organizationId, assetIds, effectiveCover || undefined);
    const assetMap = new Map(assets.map(asset => [asset.id, asset]));

    try {
      return await this.prisma.$transaction(async tx => {
        const updated = await tx.cmsGalleryCollection.update({
          where: { id: galleryId },
          data: {
            ...(slug !== undefined ? { slug } : {}),
            ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
            ...(dto.description !== undefined ? { description: dto.description.trim() || null } : {}),
            ...(dto.category !== undefined ? { category: dto.category.trim() || null } : {}),
            ...(dto.coverMediaAssetId !== undefined ? { coverMediaAssetId: dto.coverMediaAssetId || null } : {}),
            ...(dto.featured !== undefined ? { featured: dto.featured } : {}),
            status: CmsGalleryStatus.DRAFT, approvedRevisionNumber: null,
            updatedByUserId: actorUserId,
          },
        });
        if (items) {
          await tx.cmsGalleryItem.deleteMany({ where: { galleryId } });
          if (items.length) await tx.cmsGalleryItem.createMany({
            data: items.map((item, position) => ({ galleryId, mediaAssetId: item.mediaAssetId, position, caption: item.caption, altText: item.altText })),
          });
        }
        const currentItems = items ?? await tx.cmsGalleryItem.findMany({ where: { galleryId }, orderBy: { position: 'asc' } });
        const revisionAssets = items === undefined
          ? await tx.cmsMediaAsset.findMany({ where: { id: { in: currentItems.map(item => item.mediaAssetId) }, organizationId }, select: { id: true, fileName: true, kind: true, publicUrl: true, altText: true } })
          : assets;
        const revisionAssetMap = new Map(revisionAssets.map(asset => [asset.id, asset]));
        const revisionSnapshot = currentItems.map(item => ({
          mediaAssetId: item.mediaAssetId,
          fileName: revisionAssetMap.get(item.mediaAssetId)?.fileName ?? '',
          kind: revisionAssetMap.get(item.mediaAssetId)?.kind ?? CmsMediaKind.IMAGE,
          publicUrl: revisionAssetMap.get(item.mediaAssetId)?.publicUrl ?? null,
          caption: item.caption,
          altText: item.altText || revisionAssetMap.get(item.mediaAssetId)?.altText || null,
        })) as Prisma.InputJsonValue;
        const latest = await tx.cmsGalleryRevision.aggregate({ where: { galleryId }, _max: { revisionNumber: true } });
        await tx.cmsGalleryRevision.create({
          data: {
            galleryId, revisionNumber: (latest._max.revisionNumber ?? 0) + 1,
            title: updated.title, slug: updated.slug, description: updated.description,
            category: updated.category, coverMediaAssetId: updated.coverMediaAssetId,
            featured: updated.featured, items: revisionSnapshot,
            createdByUserId: actorUserId, changeNote: dto.changeNote?.trim() || null,
          },
        });
        await tx.cmsUniversalPreviewGrant.updateMany({
          where: { organizationId, contentType: 'GALLERY', contentId: galleryId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await tx.auditLog.create({
          data: {
            organizationId, actorUserId, action: 'UPDATE', entityType: 'CmsGalleryCollection',
            entityId: galleryId,
            oldValue: { title: existing.title, slug: existing.slug, status: existing.status },
            newValue: { title: updated.title, slug: updated.slug, itemCount: currentItems.length, status: updated.status },
          },
        });
        return updated;
      });
    } catch (error) { this.rethrowUniqueConflict(error); }
  }

  private normalizeSlug(value: string) {
    const slug = value.trim().toLowerCase();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new BadRequestException('Use a lowercase URL slug with letters, numbers and hyphens.');
    return slug;
  }

  private normalizeItems(items: { mediaAssetId: string; caption?: string; altText?: string }[]) {
    if (!Array.isArray(items) || items.length > 100) throw new BadRequestException('A gallery can contain up to 100 media items.');
    const normalized = items.map(item => ({
      mediaAssetId: item.mediaAssetId.trim(),
      caption: item.caption?.trim() || null,
      altText: item.altText?.trim() || null,
    }));
    if (normalized.some(item => !item.mediaAssetId)) throw new BadRequestException('Every gallery item must reference a media asset.');
    if (new Set(normalized.map(item => item.mediaAssetId)).size !== normalized.length) throw new BadRequestException('A media asset can only appear once in a gallery.');
    return normalized;
  }

  private async validateAssets(organizationId: string, itemIds: string[], coverId?: string) {
    const ids = [...new Set([...itemIds, ...(coverId ? [coverId] : [])])];
    if (!ids.length) return [];
    const assets = await this.prisma.cmsMediaAsset.findMany({
      where: { id: { in: ids }, organizationId, status: CmsMediaStatus.PUBLISHED, publicUrl: { not: null } },
      select: { id: true, fileName: true, kind: true, publicUrl: true, altText: true },
    });
    if (assets.length !== ids.length) throw new BadRequestException('Select only published media assets belonging to this organization.');
    if (coverId && assets.find(asset => asset.id === coverId)?.kind !== CmsMediaKind.IMAGE) {
      throw new BadRequestException('A gallery cover must be a published image.');
    }
    return assets;
  }

  private rethrowUniqueConflict(error: unknown): never {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
      throw new ConflictException('A gallery with this URL slug already exists.');
    }
    throw error;
  }
}
