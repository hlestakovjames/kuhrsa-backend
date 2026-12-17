import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { CmsBannerPlacement, CmsBannerReviewDecision, CmsBannerStatus, CmsMediaKind, CmsMediaStatus, Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCmsBannerDto } from './dto/create-cms-banner.dto';
import { UpdateCmsBannerDto } from './dto/update-cms-banner.dto';

@Injectable()
export class CmsBannerService {
  constructor(private readonly prisma: PrismaService) {}

  async list(organizationId: string) {
    return this.prisma.cmsBanner.findMany({
      where: { organizationId },
      include: { mediaAsset: { select: { id: true, fileName: true, publicUrl: true, altText: true } }, _count: { select: { revisions: true, reviews: true } } },
      orderBy: [{ updatedAt: 'desc' }],
    });
  }

  async get(organizationId: string, bannerId: string) {
    const banner = await this.prisma.cmsBanner.findFirst({
      where: { id: bannerId, organizationId },
      include: {
        mediaAsset: { select: { id: true, fileName: true, publicUrl: true, altText: true } },
        revisions: { orderBy: { revisionNumber: 'desc' } },
        reviews: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!banner) throw new NotFoundException('Banner not found.');
    return banner;
  }

  async create(organizationId: string, actorUserId: string, dto: CreateCmsBannerDto) {
    this.validateText(dto.title, dto.message);
    this.validateSchedule(dto.startAt, dto.endAt);
    const media = await this.validateMedia(organizationId, dto.mediaAssetId);
    const values = this.values(dto, media);
    return this.prisma.$transaction(async tx => {
      const banner = await tx.cmsBanner.create({
        data: {
          organizationId, ...values, status: CmsBannerStatus.DRAFT,
          createdByUserId: actorUserId, updatedByUserId: actorUserId,
        },
      });
      await tx.cmsBannerRevision.create({
        data: { bannerId: banner.id, revisionNumber: 1, snapshot: this.snapshot(values, media) as Prisma.InputJsonValue,
          changeNote: dto.changeNote?.trim() || 'Initial banner draft', createdByUserId: actorUserId },
      });
      await tx.auditLog.create({
        data: { organizationId, actorUserId, action: 'CREATE', entityType: 'CmsBanner', entityId: banner.id,
          newValue: { title: banner.title, placement: banner.placement, status: banner.status } },
      });
      return banner;
    });
  }

  async update(organizationId: string, actorUserId: string, bannerId: string, dto: UpdateCmsBannerDto) {
    const existing = await this.prisma.cmsBanner.findFirst({ where: { id: bannerId, organizationId } });
    if (!existing) throw new NotFoundException('Banner not found.');
    if (existing.status === CmsBannerStatus.ARCHIVED) throw new ConflictException('Archived banners cannot be edited.');
    const title = dto.title === undefined ? existing.title : dto.title.trim();
    const message = dto.message === undefined ? existing.message : dto.message.trim();
    this.validateText(title, message);
    const startAt = dto.startAt === undefined ? existing.startAt : dto.startAt ? new Date(dto.startAt) : null;
    const endAt = dto.endAt === undefined ? existing.endAt : dto.endAt ? new Date(dto.endAt) : null;
    this.validateSchedule(startAt?.toISOString(), endAt?.toISOString());
    const mediaAssetId = dto.mediaAssetId ?? existing.mediaAssetId;
    const media = await this.validateMedia(organizationId, mediaAssetId);
    const values = {
      title,
      eyebrow: dto.eyebrow === undefined ? existing.eyebrow : dto.eyebrow?.trim() || null,
      message,
      mediaAssetId,
      placement: dto.placement ?? existing.placement,
      ctaLabel: dto.ctaLabel === undefined ? existing.ctaLabel : dto.ctaLabel?.trim() || null,
      ctaUrl: dto.ctaUrl === undefined ? existing.ctaUrl : this.normalizeCta(dto.ctaUrl),
      priority: dto.priority ?? existing.priority,
      startAt, endAt,
    };
    return this.prisma.$transaction(async tx => {
      const latest = await tx.cmsBannerRevision.aggregate({ where: { bannerId }, _max: { revisionNumber: true } });
      const revisionNumber = (latest._max.revisionNumber ?? 0) + 1;
      const updated = await tx.cmsBanner.update({
        where: { id: bannerId },
        data: { ...values, status: CmsBannerStatus.DRAFT, approvedRevisionNumber: null, updatedByUserId: actorUserId },
      });
      await tx.cmsBannerRevision.create({
        data: { bannerId, revisionNumber, snapshot: this.snapshot(values, media) as Prisma.InputJsonValue,
          changeNote: dto.changeNote?.trim() || null, createdByUserId: actorUserId },
      });
      await tx.cmsUniversalPreviewGrant.updateMany({
        where: { organizationId, contentType: 'BANNER', contentId: bannerId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.auditLog.create({
        data: { organizationId, actorUserId, action: 'UPDATE', entityType: 'CmsBanner', entityId: bannerId,
          oldValue: { title: existing.title, status: existing.status }, newValue: { title, status: updated.status, revisionNumber } },
      });
      return updated;
    });
  }

  async submitForReview(organizationId: string, actorUserId: string, bannerId: string) {
    return this.prisma.$transaction(async tx => {
      const banner = await tx.cmsBanner.findFirst({ where: { id: bannerId, organizationId } });
      if (!banner) throw new NotFoundException('Banner not found.');
      if (banner.status !== CmsBannerStatus.DRAFT && banner.status !== CmsBannerStatus.CHANGES_REQUESTED) {
        throw new ConflictException('Only draft banners or banners with requested changes can be submitted.');
      }
      const latest = await tx.cmsBannerRevision.aggregate({ where: { bannerId }, _max: { revisionNumber: true } });
      if (!latest._max.revisionNumber) throw new ConflictException('A saved banner revision is required before review.');
      const updated = await tx.cmsBanner.update({
        where: { id: bannerId }, data: { status: CmsBannerStatus.IN_REVIEW, approvedRevisionNumber: null, updatedByUserId: actorUserId },
      });
      await this.revokePreview(tx, organizationId, bannerId);
      await tx.auditLog.create({ data: { organizationId, actorUserId, action: 'OTHER', entityType: 'CmsBanner', entityId: bannerId, newValue: { status: updated.status } } });
      return updated;
    });
  }

  async review(organizationId: string, reviewerUserId: string, bannerId: string, decision: CmsBannerReviewDecision, notes?: string) {
    return this.prisma.$transaction(async tx => {
      const banner = await tx.cmsBanner.findFirst({ where: { id: bannerId, organizationId } });
      if (!banner) throw new NotFoundException('Banner not found.');
      if (banner.status !== CmsBannerStatus.IN_REVIEW) throw new ConflictException('Only banners under review can receive a decision.');
      const latest = await tx.cmsBannerRevision.aggregate({ where: { bannerId }, _max: { revisionNumber: true } });
      const revisionNumber = latest._max.revisionNumber;
      if (!revisionNumber) throw new ConflictException('No banner revision is available to review.');
      const review = await tx.cmsBannerReview.create({
        data: { bannerId, revisionNumber, decision, notes: notes?.trim() || null, reviewerUserId },
      });
      const status = decision === CmsBannerReviewDecision.APPROVED ? CmsBannerStatus.APPROVED : CmsBannerStatus.CHANGES_REQUESTED;
      const updated = await tx.cmsBanner.update({
        where: { id: bannerId },
        data: { status, approvedRevisionNumber: decision === CmsBannerReviewDecision.APPROVED ? revisionNumber : null, updatedByUserId: reviewerUserId },
      });
      await this.revokePreview(tx, organizationId, bannerId);
      await tx.auditLog.create({
        data: { organizationId, actorUserId: reviewerUserId, action: decision === CmsBannerReviewDecision.APPROVED ? 'APPROVE' : 'REJECT',
          entityType: 'CmsBanner', entityId: bannerId, newValue: { status, revisionNumber, notes: notes?.trim() || null } },
      });
      return { banner: updated, review };
    });
  }

  async publish(organizationId: string, publisherUserId: string, bannerId: string) {
    return this.prisma.$transaction(async tx => {
      const banner = await tx.cmsBanner.findFirst({ where: { id: bannerId, organizationId } });
      if (!banner) throw new NotFoundException('Banner not found.');
      if (banner.status !== CmsBannerStatus.APPROVED || !banner.approvedRevisionNumber) {
        throw new ConflictException('Only an approved banner revision can be published.');
      }
      const revision = await tx.cmsBannerRevision.findFirst({ where: { bannerId, revisionNumber: banner.approvedRevisionNumber } });
      if (!revision) throw new ConflictException('The approved banner revision is unavailable.');
      const latest = await tx.cmsBannerRevision.aggregate({ where: { bannerId }, _max: { revisionNumber: true } });
      if (latest._max.revisionNumber !== banner.approvedRevisionNumber) {
        throw new ConflictException('The approved revision is no longer the latest revision.');
      }
      const snapshot = revision.snapshot as Prisma.JsonObject;
      this.validateSchedule(typeof snapshot.startAt === 'string' ? snapshot.startAt : undefined, typeof snapshot.endAt === 'string' ? snapshot.endAt : undefined);
      const updated = await tx.cmsBanner.update({
        where: { id: bannerId },
        data: { status: CmsBannerStatus.PUBLISHED, publishedRevisionNumber: revision.revisionNumber,
          publishedAt: new Date(), publishedByUserId: publisherUserId, updatedByUserId: publisherUserId },
      });
      await this.revokePreview(tx, organizationId, bannerId);
      await tx.auditLog.create({
        data: { organizationId, actorUserId: publisherUserId, action: 'OTHER', entityType: 'CmsBanner', entityId: bannerId,
          newValue: { status: updated.status, revisionNumber: updated.publishedRevisionNumber, publishedAt: updated.publishedAt } },
      });
      return updated;
    });
  }

  async archive(organizationId: string, actorUserId: string, bannerId: string) {
    return this.prisma.$transaction(async tx => {
      const banner = await tx.cmsBanner.findFirst({ where: { id: bannerId, organizationId } });
      if (!banner) throw new NotFoundException('Banner not found.');
      if (banner.status === CmsBannerStatus.ARCHIVED) return banner;
      const updated = await tx.cmsBanner.update({ where: { id: bannerId }, data: { status: CmsBannerStatus.ARCHIVED, updatedByUserId: actorUserId } });
      await this.revokePreview(tx, organizationId, bannerId);
      await tx.auditLog.create({ data: { organizationId, actorUserId, action: 'UPDATE', entityType: 'CmsBanner', entityId: bannerId,
        oldValue: { status: banner.status }, newValue: { status: updated.status } } });
      return updated;
    });
  }

  async publicList(organizationCode: string, placement?: CmsBannerPlacement) {
    if (!organizationCode?.trim()) throw new BadRequestException('An organization code is required.');
    const banners = await this.prisma.cmsBanner.findMany({
      where: { organization: { code: organizationCode.trim() }, status: { not: CmsBannerStatus.ARCHIVED }, publishedRevisionNumber: { not: null },
        },
      select: { id: true, publishedRevisionNumber: true, publishedAt: true },
      orderBy: [{ priority: 'asc' }, { publishedAt: 'desc' }],
    });
    const now = Date.now();
    const results = await Promise.all(banners.map(async banner => {
      const revision = await this.prisma.cmsBannerRevision.findFirst({ where: { bannerId: banner.id, revisionNumber: banner.publishedRevisionNumber! } });
      if (!revision || !revision.snapshot || typeof revision.snapshot !== 'object' || Array.isArray(revision.snapshot)) return null;
      const snapshot = revision.snapshot as Prisma.JsonObject;
      const startAt = typeof snapshot.startAt === 'string' ? Date.parse(snapshot.startAt) : null;
      const endAt = typeof snapshot.endAt === 'string' ? Date.parse(snapshot.endAt) : null;
      if (startAt !== null && startAt > now) return null;
      if (endAt !== null && endAt <= now) return null;
      const projected = this.project(snapshot, banner.publishedAt);
      return !placement || projected.placement === placement ? projected : null;
    }));
    return results.filter((item): item is NonNullable<typeof item> => item !== null)
      .sort((a, b) => a.priority - b.priority || new Date(b.publishedAt ?? 0).getTime() - new Date(a.publishedAt ?? 0).getTime());
  }

  private async validateMedia(organizationId: string, mediaAssetId: string) {
    const media = await this.prisma.cmsMediaAsset.findFirst({
      where: { id: mediaAssetId, organizationId, kind: CmsMediaKind.IMAGE, status: CmsMediaStatus.PUBLISHED, publicUrl: { not: null } },
      select: { id: true, fileName: true, publicUrl: true, altText: true, kind: true },
    });
    if (!media?.publicUrl) throw new BadRequestException('Select a published image from this organization.');
    return media;
  }

  private values(dto: CreateCmsBannerDto, media: { id: string; publicUrl: string | null; fileName: string; altText: string | null }) {
    return {
      title: dto.title.trim(), eyebrow: dto.eyebrow?.trim() || null, message: dto.message.trim(),
      mediaAssetId: media.id, placement: dto.placement, ctaLabel: dto.ctaLabel?.trim() || null,
      ctaUrl: this.normalizeCta(dto.ctaUrl), priority: dto.priority ?? 0,
      startAt: dto.startAt ? new Date(dto.startAt) : null, endAt: dto.endAt ? new Date(dto.endAt) : null,
    };
  }

  private snapshot(values: Record<string, any>, media: { id: string; publicUrl: string | null; fileName: string; altText: string | null }) {
    return {
      ...values, startAt: values.startAt?.toISOString() ?? null, endAt: values.endAt?.toISOString() ?? null,
      mediaAssetId: media.id, mediaUrl: media.publicUrl, mediaAlt: media.altText, mediaFileName: media.fileName,
    };
  }

  private project(snapshot: Prisma.JsonObject, publishedAt: Date | null) {
    return {
      title: typeof snapshot.title === 'string' ? snapshot.title : '',
      eyebrow: typeof snapshot.eyebrow === 'string' ? snapshot.eyebrow : null,
      message: typeof snapshot.message === 'string' ? snapshot.message : '',
      mediaAssetId: typeof snapshot.mediaAssetId === 'string' ? snapshot.mediaAssetId : '',
      image: typeof snapshot.mediaUrl === 'string' ? snapshot.mediaUrl : '',
      imageAlt: typeof snapshot.mediaAlt === 'string' ? snapshot.mediaAlt : '',
      placement: snapshot.placement,
      cta: typeof snapshot.ctaLabel === 'string' && typeof snapshot.ctaUrl === 'string' ? { label: snapshot.ctaLabel, href: snapshot.ctaUrl } : null,
      priority: typeof snapshot.priority === 'number' ? snapshot.priority : 0,
      publishedAt,
    };
  }

  private validateText(title: string, message: string) {
    if (!title.trim() || !message.trim()) throw new BadRequestException('Banner title and message are required.');
  }

  private validateSchedule(startAt?: string | null, endAt?: string | null) {
    if (startAt && endAt && new Date(startAt).getTime() >= new Date(endAt).getTime()) {
      throw new BadRequestException('Banner end date must be later than its start date.');
    }
  }

  private normalizeCta(value?: string | null) {
    if (!value?.trim()) return null;
    const trimmed = value.trim();
    if (trimmed.startsWith('/') || /^https:\/\//i.test(trimmed)) return trimmed;
    throw new BadRequestException('Banner call-to-action URL must be a relative path or secure HTTPS URL.');
  }

  private async revokePreview(tx: any, organizationId: string, bannerId: string) {
    await tx.cmsUniversalPreviewGrant.updateMany({
      where: { organizationId, contentType: 'BANNER', contentId: bannerId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }
}
