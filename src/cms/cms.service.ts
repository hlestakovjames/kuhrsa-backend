import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import { CmsPageReviewDecision, CmsPageStatus, Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCmsPageDto } from './dto/create-cms-page.dto';
import { UpdateCmsPageDto } from './dto/update-cms-page.dto';

const PREVIEW_TTL_MS = 30 * 60 * 1000;

@Injectable()
export class CmsService {
  constructor(private readonly prisma: PrismaService) {}

  listPages(organizationId: string) {
    return this.prisma.cmsPage.findMany({
      where: { organizationId },
      select: {
        id: true, slug: true, title: true, introduction: true, seoTitle: true,
        seoDescription: true, heroImageUrl: true, heroImageAlt: true, status: true, approvedRevisionNumber: true,
        publishedRevisionNumber: true, publishedAt: true, createdAt: true, updatedAt: true,
      },
      orderBy: [{ updatedAt: 'desc' }, { title: 'asc' }],
    });
  }

  async getPage(organizationId: string, pageId: string) {
    const page = await this.prisma.cmsPage.findFirst({
      where: { id: pageId, organizationId },
      include: {
        revisions: { orderBy: { revisionNumber: 'desc' } },
        reviews: { orderBy: { createdAt: 'desc' }, take: 20 },
      },
    });
    if (!page) throw new NotFoundException('CMS page not found.');
    return page;
  }

  async createPage(organizationId: string, actorUserId: string, dto: CreateCmsPageDto) {
    const sections = this.validateSections(dto.sections);
    const slug = this.normalizeSlug(dto.slug);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const page = await tx.cmsPage.create({
          data: {
            organizationId, slug, title: dto.title.trim(),
            introduction: dto.introduction?.trim() || null, sections,
            seoTitle: dto.seoTitle?.trim() || null,
            seoDescription: dto.seoDescription?.trim() || null,
            heroImageUrl: this.validateImageUrl(dto.heroImageUrl),
            heroImageAlt: dto.heroImageAlt?.trim() || null,
            createdByUserId: actorUserId, updatedByUserId: actorUserId,
          },
        });
        await tx.cmsPageRevision.create({
          data: {
            pageId: page.id, revisionNumber: 1, title: page.title, slug: page.slug,
            introduction: page.introduction, sections: this.toInputJson(page.sections),
            seoTitle: page.seoTitle, seoDescription: page.seoDescription,
            heroImageUrl: page.heroImageUrl, heroImageAlt: page.heroImageAlt,
            createdByUserId: actorUserId, changeNote: dto.changeNote?.trim() || 'Initial draft',
          },
        });
        await tx.auditLog.create({
          data: {
            organizationId, actorUserId, action: 'CREATE', entityType: 'CmsPage',
            entityId: page.id, newValue: { slug: page.slug, title: page.title, status: page.status },
          },
        });
        return page;
      });
    } catch (error) { this.rethrowUniqueConflict(error); }
  }

  async updatePage(organizationId: string, actorUserId: string, pageId: string, dto: UpdateCmsPageDto) {
    const hasContentChanges = dto.slug !== undefined || dto.title !== undefined ||
      dto.introduction !== undefined || dto.sections !== undefined ||
      dto.seoTitle !== undefined || dto.seoDescription !== undefined ||
      dto.heroImageUrl !== undefined || dto.heroImageAlt !== undefined;
    if (!hasContentChanges) throw new BadRequestException('At least one page field must be supplied.');
    const sections = dto.sections === undefined ? undefined : this.validateSections(dto.sections);
    const slug = dto.slug === undefined ? undefined : this.normalizeSlug(dto.slug);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const existing = await tx.cmsPage.findFirst({ where: { id: pageId, organizationId } });
        if (!existing) throw new NotFoundException('CMS page not found.');
        if (existing.status === CmsPageStatus.ARCHIVED) throw new ConflictException('Archived pages cannot be edited.');
        const updated = await tx.cmsPage.update({
          where: { id: pageId },
          data: {
            ...(slug !== undefined ? { slug } : {}),
            ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
            ...(dto.introduction !== undefined ? { introduction: dto.introduction.trim() || null } : {}),
            ...(sections !== undefined ? { sections } : {}),
            ...(dto.seoTitle !== undefined ? { seoTitle: dto.seoTitle.trim() || null } : {}),
            ...(dto.seoDescription !== undefined ? { seoDescription: dto.seoDescription.trim() || null } : {}),
            ...(dto.heroImageUrl !== undefined ? { heroImageUrl: this.validateImageUrl(dto.heroImageUrl) } : {}),
            ...(dto.heroImageAlt !== undefined ? { heroImageAlt: dto.heroImageAlt.trim() || null } : {}),
            status: CmsPageStatus.DRAFT,
            approvedRevisionNumber: null,
            updatedByUserId: actorUserId,
          },
        });
        const latest = await tx.cmsPageRevision.aggregate({ where: { pageId }, _max: { revisionNumber: true } });
        await tx.cmsPageRevision.create({
          data: {
            pageId, revisionNumber: (latest._max.revisionNumber ?? 0) + 1,
            title: updated.title, slug: updated.slug, introduction: updated.introduction,
            sections: this.toInputJson(updated.sections), seoTitle: updated.seoTitle,
            seoDescription: updated.seoDescription, heroImageUrl: updated.heroImageUrl,
            heroImageAlt: updated.heroImageAlt, createdByUserId: actorUserId,
            changeNote: dto.changeNote?.trim() || null,
          },
        });
        await tx.cmsPreviewGrant.updateMany({ where: { pageId, revokedAt: null }, data: { revokedAt: new Date() } });
        await tx.cmsUniversalPreviewGrant.updateMany({ where: { organizationId, contentType: 'PAGE', contentId: pageId, revokedAt: null }, data: { revokedAt: new Date() } });
        await tx.auditLog.create({
          data: {
            organizationId, actorUserId, action: 'UPDATE', entityType: 'CmsPage', entityId: pageId,
            oldValue: { slug: existing.slug, title: existing.title, status: existing.status },
            newValue: { slug: updated.slug, title: updated.title, status: updated.status },
          },
        });
        return updated;
      });
    } catch (error) { this.rethrowUniqueConflict(error); }
  }

  async submitForReview(organizationId: string, actorUserId: string, pageId: string) {
    return this.prisma.$transaction(async (tx) => {
      const page = await tx.cmsPage.findFirst({ where: { id: pageId, organizationId } });
      if (!page) throw new NotFoundException('CMS page not found.');
      if (page.status === CmsPageStatus.ARCHIVED) throw new ConflictException('Archived pages cannot be submitted.');
      if (page.status !== CmsPageStatus.DRAFT && page.status !== CmsPageStatus.CHANGES_REQUESTED) throw new ConflictException('Only a draft or a revision with requested changes can be submitted for review.');
      const latest = await tx.cmsPageRevision.aggregate({ where: { pageId }, _max: { revisionNumber: true } });
      if (!latest._max.revisionNumber) throw new ConflictException('A page revision is required before review.');
      const updated = await tx.cmsPage.update({
        where: { id: pageId }, data: { status: CmsPageStatus.IN_REVIEW, approvedRevisionNumber: null, updatedByUserId: actorUserId },
      });
      await tx.cmsPreviewGrant.updateMany({ where: { pageId, revokedAt: null }, data: { revokedAt: new Date() } });
        await tx.cmsUniversalPreviewGrant.updateMany({ where: { organizationId, contentType: 'PAGE', contentId: pageId, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.auditLog.create({
        data: { organizationId, actorUserId, action: 'OTHER', entityType: 'CmsPage', entityId: pageId,
          newValue: { status: updated.status, revisionNumber: latest._max.revisionNumber } },
      });
      return { page: updated, revisionNumber: latest._max.revisionNumber };
    });
  }

  async createPreviewGrant(organizationId: string, actorUserId: string, pageId: string) {
    const page = await this.prisma.cmsPage.findFirst({
      where: { id: pageId, organizationId, status: { not: CmsPageStatus.ARCHIVED } },
    });
    if (!page) throw new NotFoundException('CMS page not found.');
    const latest = await this.prisma.cmsPageRevision.aggregate({ where: { pageId }, _max: { revisionNumber: true } });
    const revisionNumber = latest._max.revisionNumber;
    if (!revisionNumber) throw new ConflictException('A page revision is required for preview.');
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + PREVIEW_TTL_MS);
    await this.prisma.cmsPreviewGrant.create({
      data: { pageId, revisionNumber, tokenHash: this.hashToken(token), expiresAt, createdByUserId: actorUserId },
    });
    return { token, revisionNumber, expiresAt };
  }

  async reviewPage(
    organizationId: string, reviewerUserId: string, pageId: string,
    decision: CmsPageReviewDecision, notes?: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const page = await tx.cmsPage.findFirst({ where: { id: pageId, organizationId } });
      if (!page) throw new NotFoundException('CMS page not found.');
      if (page.status !== CmsPageStatus.IN_REVIEW) throw new ConflictException('Only pages under review can receive a decision.');
      const latest = await tx.cmsPageRevision.aggregate({ where: { pageId }, _max: { revisionNumber: true } });
      const revisionNumber = latest._max.revisionNumber;
      if (!revisionNumber) throw new ConflictException('No revision is available to review.');
      const review = await tx.cmsPageReview.create({
        data: { pageId, revisionNumber, decision, notes: notes?.trim() || null, reviewerUserId },
      });
      const status = decision === CmsPageReviewDecision.APPROVED ? CmsPageStatus.APPROVED : CmsPageStatus.CHANGES_REQUESTED;
      const updated = await tx.cmsPage.update({
        where: { id: pageId },
        data: {
          status,
          approvedRevisionNumber: decision === CmsPageReviewDecision.APPROVED ? revisionNumber : null,
          updatedByUserId: reviewerUserId,
        },
      });
      await tx.cmsUniversalPreviewGrant.updateMany({ where: { organizationId, contentType: 'PAGE', contentId: pageId, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.auditLog.create({
        data: { organizationId, actorUserId: reviewerUserId, action: decision === CmsPageReviewDecision.APPROVED ? 'APPROVE' : 'REJECT',
          entityType: 'CmsPage', entityId: pageId, newValue: { status, revisionNumber, notes: notes?.trim() || null } },
      });
      return { page: updated, review };
    });
  }

  async publishPage(organizationId: string, publisherUserId: string, pageId: string) {
    return this.prisma.$transaction(async (tx) => {
      const page = await tx.cmsPage.findFirst({ where: { id: pageId, organizationId } });
      if (!page) throw new NotFoundException('CMS page not found.');
      if (page.status !== CmsPageStatus.APPROVED || !page.approvedRevisionNumber) {
        throw new ConflictException('Only an approved page revision can be published.');
      }
      const latest = await tx.cmsPageRevision.aggregate({ where: { pageId }, _max: { revisionNumber: true } });
      if (latest._max.revisionNumber !== page.approvedRevisionNumber) {
        throw new ConflictException('The approved revision is no longer the latest revision. Submit the latest draft for review.');
      }
      const slugConflict = await tx.cmsPage.findFirst({
        where: {
          organizationId,
          publishedSlug: page.slug,
          id: { not: pageId },
          status: { not: CmsPageStatus.ARCHIVED },
        },
        select: { id: true },
      });
      if (slugConflict) throw new ConflictException('Another published page already uses this public slug.');

      const published = await tx.cmsPage.update({
        where: { id: pageId },
        data: {
          status: CmsPageStatus.PUBLISHED,
          publishedRevisionNumber: page.approvedRevisionNumber,
          publishedSlug: page.slug,
          publishedAt: new Date(),
          publishedByUserId: publisherUserId,
          updatedByUserId: publisherUserId,
        },
      });
      await tx.cmsPreviewGrant.updateMany({ where: { pageId, revokedAt: null }, data: { revokedAt: new Date() } });
        await tx.cmsUniversalPreviewGrant.updateMany({ where: { organizationId, contentType: 'PAGE', contentId: pageId, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.auditLog.create({
        data: { organizationId, actorUserId: publisherUserId, action: 'OTHER', entityType: 'CmsPage', entityId: pageId,
          newValue: { status: published.status, revisionNumber: published.publishedRevisionNumber, publishedAt: published.publishedAt } },
      });
      return published;
    });
  }

  async getPreviewByToken(token: string) {
    if (!token || token.length > 128) throw new NotFoundException('Preview is unavailable or has expired.');
    const grant = await this.prisma.cmsPreviewGrant.findFirst({
      where: { tokenHash: this.hashToken(token), revokedAt: null, expiresAt: { gt: new Date() } },
    });
    if (!grant) throw new NotFoundException('Preview is unavailable or has expired.');
    const revision = await this.prisma.cmsPageRevision.findFirst({
      where: { pageId: grant.pageId, revisionNumber: grant.revisionNumber },
    });
    if (!revision) throw new NotFoundException('Preview revision is unavailable.');
    return {
      title: revision.title, slug: revision.slug, introduction: revision.introduction,
      sections: revision.sections, seoTitle: revision.seoTitle, seoDescription: revision.seoDescription,
      heroImageUrl: revision.heroImageUrl, heroImageAlt: revision.heroImageAlt,
      revisionNumber: revision.revisionNumber, preview: true, expiresAt: grant.expiresAt,
    };
  }

  async getPublishedPage(organizationCode: string, slug: string) {
    const page = await this.prisma.cmsPage.findFirst({
      where: { publishedSlug: slug, status: { not: CmsPageStatus.ARCHIVED }, publishedRevisionNumber: { not: null }, organization: { code: organizationCode } },
      select: { id: true, publishedRevisionNumber: true, publishedAt: true },
    });
    if (!page?.publishedRevisionNumber) throw new NotFoundException('Published page not found.');
    const revision = await this.prisma.cmsPageRevision.findFirst({
      where: { pageId: page.id, revisionNumber: page.publishedRevisionNumber },
    });
    if (!revision) throw new NotFoundException('Published page revision not found.');
    return {
      title: revision.title, slug: revision.slug, introduction: revision.introduction,
      sections: revision.sections, seoTitle: revision.seoTitle, seoDescription: revision.seoDescription,
      heroImageUrl: revision.heroImageUrl, heroImageAlt: revision.heroImageAlt,
      publishedAt: page.publishedAt,
    };
  }

  async archivePage(organizationId: string, actorUserId: string, pageId: string) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.cmsPage.findFirst({ where: { id: pageId, organizationId } });
      if (!existing) throw new NotFoundException('CMS page not found.');
      if (existing.status === CmsPageStatus.ARCHIVED) return existing;
      const updated = await tx.cmsPage.update({
        where: { id: pageId }, data: { status: CmsPageStatus.ARCHIVED, updatedByUserId: actorUserId },
      });
      await tx.cmsPreviewGrant.updateMany({ where: { pageId, revokedAt: null }, data: { revokedAt: new Date() } });
        await tx.cmsUniversalPreviewGrant.updateMany({ where: { organizationId, contentType: 'PAGE', contentId: pageId, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.auditLog.create({
        data: { organizationId, actorUserId, action: 'UPDATE', entityType: 'CmsPage', entityId: pageId,
          oldValue: { status: existing.status }, newValue: { status: updated.status } },
      });
      return updated;
    });
  }

  private hashToken(token: string) { return createHash('sha256').update(token).digest('hex'); }
  private normalizeSlug(value: string) {
    const slug = value.trim().toLowerCase();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new BadRequestException('Page slug must use lowercase letters, numbers and hyphens.');
    return slug;
  }
  private validateImageUrl(value?: string | null): string | null {
    const candidate = value?.trim();
    if (!candidate) return null;
    if (candidate.startsWith('/') && !candidate.startsWith('//')) return candidate;
    let parsed: URL;
    try { parsed = new URL(candidate); } catch {
      throw new BadRequestException('Image URL must be a root-relative path or a published KUHRSA media URL.');
    }
    const endpointValue = process.env.AWS_ENDPOINT_URL_S3?.trim();
    const publicBucket = process.env.NEON_PUBLIC_MEDIA_BUCKET?.trim();
    if (!endpointValue || !publicBucket || parsed.origin !== new URL(endpointValue).origin ||
      !parsed.pathname.startsWith('/' + publicBucket + '/')) {
      throw new BadRequestException('Only approved public KUHRSA media assets can be used in page imagery.');
    }
    return candidate;
  }

  private validateSections(value: unknown): Prisma.InputJsonValue {
    if (!Array.isArray(value) || value.length > 100) throw new BadRequestException('Page sections must be an array containing at most 100 entries.');
    if (value.some((section) => !section || typeof section !== 'object' || Array.isArray(section))) throw new BadRequestException('Each page section must be a JSON object.');
    for (const section of value as Record<string, unknown>[]) {
      if (section.imageUrl !== undefined && typeof section.imageUrl !== 'string') {
        throw new BadRequestException('Section imageUrl must be a string.');
      }
      if (typeof section.imageUrl === 'string') this.validateImageUrl(section.imageUrl);
    }
    const serialized = JSON.stringify(value);
    if (serialized.length > 1_000_000) throw new BadRequestException('Page section content exceeds the 1 MB limit.');
    return JSON.parse(serialized) as Prisma.InputJsonValue;
  }
  private toInputJson(value: Prisma.JsonValue): Prisma.InputJsonValue {
    return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
  }
  private rethrowUniqueConflict(error: unknown): never {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') {
      throw new ConflictException('A page with this slug already exists.');
    }
    throw error;
  }
}
