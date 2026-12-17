import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { createHash, randomBytes } from 'crypto';
import { CmsArticleStatus, CmsBannerStatus, CmsGalleryStatus, CmsPageStatus, CmsPreviewContentType } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const PREVIEW_TTL_MS = 30 * 60 * 1000;
const unavailable = 'Preview is unavailable or has expired.';

@Injectable()
export class CmsPreviewService {
  constructor(private readonly prisma: PrismaService) {}

  async createGrant(organizationId: string, actorUserId: string, contentType: CmsPreviewContentType, contentId: string) {
    let revision: { id: string; revisionNumber: number } | null = null;

    if (contentType === CmsPreviewContentType.PAGE) {
      const page = await this.prisma.cmsPage.findFirst({
        where: { id: contentId, organizationId, status: { not: CmsPageStatus.ARCHIVED } },
        select: { id: true },
      });
      if (!page) throw new NotFoundException('Content not found.');
      revision = await this.prisma.cmsPageRevision.findFirst({
        where: { pageId: contentId }, orderBy: { revisionNumber: 'desc' },
        select: { id: true, revisionNumber: true },
      });
    } else if (contentType === CmsPreviewContentType.ARTICLE) {
      const article = await this.prisma.cmsArticle.findFirst({
        where: { id: contentId, organizationId, status: { not: CmsArticleStatus.ARCHIVED } },
        select: { id: true },
      });
      if (!article) throw new NotFoundException('Content not found.');
      revision = await this.prisma.cmsArticleRevision.findFirst({
        where: { articleId: contentId }, orderBy: { revisionNumber: 'desc' },
        select: { id: true, revisionNumber: true },
      });
    } else if (contentType === CmsPreviewContentType.GALLERY) {
      const gallery = await this.prisma.cmsGalleryCollection.findFirst({
        where: { id: contentId, organizationId, status: { not: CmsGalleryStatus.ARCHIVED } },
        select: { id: true },
      });
      if (!gallery) throw new NotFoundException('Content not found.');
      revision = await this.prisma.cmsGalleryRevision.findFirst({
        where: { galleryId: contentId }, orderBy: { revisionNumber: 'desc' },
        select: { id: true, revisionNumber: true },
      });
    } else if (contentType === CmsPreviewContentType.BANNER) {
      const banner = await this.prisma.cmsBanner.findFirst({
        where: { id: contentId, organizationId, status: { not: CmsBannerStatus.ARCHIVED } },
        select: { id: true },
      });
      if (!banner) throw new NotFoundException('Content not found.');
      revision = await this.prisma.cmsBannerRevision.findFirst({
        where: { bannerId: contentId }, orderBy: { revisionNumber: 'desc' },
        select: { id: true, revisionNumber: true },
      });
    } else {
      throw new NotFoundException('Content not found.');
    }

    if (!revision) throw new ConflictException('A saved revision is required for preview.');
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + PREVIEW_TTL_MS);
    await this.prisma.cmsUniversalPreviewGrant.create({
      data: {
        organizationId, contentType, contentId, revisionId: revision.id,
        revisionNumber: revision.revisionNumber, tokenHash: this.hashToken(token),
        expiresAt, createdByUserId: actorUserId,
      },
    });
    return { token, contentType, revisionId: revision.id, revisionNumber: revision.revisionNumber, expiresAt };
  }

  async getPreviewByToken(token: string) {
    if (!token || token.length > 128) throw new NotFoundException(unavailable);
    const grant = await this.prisma.cmsUniversalPreviewGrant.findFirst({
      where: { tokenHash: this.hashToken(token), revokedAt: null, expiresAt: { gt: new Date() } },
    });
    if (!grant) {
      // Keep already-issued page preview links valid until their original short expiry.
      const legacyGrant = await this.prisma.cmsPreviewGrant.findFirst({
        where: { tokenHash: this.hashToken(token), revokedAt: null, expiresAt: { gt: new Date() } },
      });
      if (!legacyGrant) throw new NotFoundException(unavailable);
      const legacyPage = await this.prisma.cmsPage.findFirst({
        where: { id: legacyGrant.pageId, status: { not: CmsPageStatus.ARCHIVED } },
        select: { id: true },
      });
      if (!legacyPage) throw new NotFoundException(unavailable);
      const legacyRevision = await this.prisma.cmsPageRevision.findFirst({
        where: { pageId: legacyGrant.pageId, revisionNumber: legacyGrant.revisionNumber },
      });
      if (!legacyRevision) throw new NotFoundException(unavailable);
      return {
        contentType: CmsPreviewContentType.PAGE,
        revisionId: legacyRevision.id,
        revisionNumber: legacyRevision.revisionNumber,
        expiresAt: legacyGrant.expiresAt,
        preview: true,
        content: {
          title: legacyRevision.title, slug: legacyRevision.slug,
          introduction: legacyRevision.introduction, sections: legacyRevision.sections,
          seoTitle: legacyRevision.seoTitle, seoDescription: legacyRevision.seoDescription,
          heroImageUrl: legacyRevision.heroImageUrl, heroImageAlt: legacyRevision.heroImageAlt,
        },
        title: legacyRevision.title, slug: legacyRevision.slug,
        introduction: legacyRevision.introduction, sections: legacyRevision.sections,
        seoTitle: legacyRevision.seoTitle, seoDescription: legacyRevision.seoDescription,
        heroImageUrl: legacyRevision.heroImageUrl, heroImageAlt: legacyRevision.heroImageAlt,
      };
    }

    if (grant.contentType === CmsPreviewContentType.PAGE) {
      const page = await this.prisma.cmsPage.findFirst({
        where: { id: grant.contentId, organizationId: grant.organizationId, status: { not: CmsPageStatus.ARCHIVED } },
        select: { id: true },
      });
      if (!page) throw new NotFoundException(unavailable);
      const revision = await this.prisma.cmsPageRevision.findFirst({
        where: { id: grant.revisionId, pageId: grant.contentId, revisionNumber: grant.revisionNumber },
      });
      if (!revision) throw new NotFoundException(unavailable);
      return {
        contentType: grant.contentType,
        revisionId: revision.id,
        revisionNumber: revision.revisionNumber,
        expiresAt: grant.expiresAt,
        preview: true,
        content: {
          title: revision.title, slug: revision.slug, introduction: revision.introduction,
          sections: revision.sections, seoTitle: revision.seoTitle, seoDescription: revision.seoDescription,
          heroImageUrl: revision.heroImageUrl, heroImageAlt: revision.heroImageAlt,
        },
        title: revision.title, slug: revision.slug, introduction: revision.introduction,
        sections: revision.sections, seoTitle: revision.seoTitle, seoDescription: revision.seoDescription,
        heroImageUrl: revision.heroImageUrl, heroImageAlt: revision.heroImageAlt,
      };
    }

    if (grant.contentType === CmsPreviewContentType.ARTICLE) {
      const article = await this.prisma.cmsArticle.findFirst({
        where: { id: grant.contentId, organizationId: grant.organizationId, status: { not: CmsArticleStatus.ARCHIVED } },
        select: { id: true },
      });
      if (!article) throw new NotFoundException(unavailable);
      const revision = await this.prisma.cmsArticleRevision.findFirst({
        where: { id: grant.revisionId, articleId: grant.contentId, revisionNumber: grant.revisionNumber },
      });
      if (!revision) throw new NotFoundException(unavailable);
      return {
        contentType: grant.contentType,
        revisionId: revision.id,
        revisionNumber: revision.revisionNumber,
        expiresAt: grant.expiresAt,
        preview: true,
        content: {
          title: revision.title, slug: revision.slug, subtitle: revision.subtitle,
          excerpt: revision.excerpt, introduction: revision.introduction, body: revision.body,
          coverImageUrl: revision.coverImageUrl, coverImageAlt: revision.coverImageAlt,
          authorName: revision.authorName, readingTime: revision.readingTime,
          featured: revision.featured, editorPick: revision.editorPick,
          seoTitle: revision.seoTitle, seoDescription: revision.seoDescription,
          taxonomies: Array.isArray(revision.taxonomies) ? revision.taxonomies : [],
          taxonomySnapshotAvailable: Array.isArray(revision.taxonomies),
        },
        title: revision.title, slug: revision.slug, subtitle: revision.subtitle,
        excerpt: revision.excerpt, introduction: revision.introduction, body: revision.body,
        coverImageUrl: revision.coverImageUrl, coverImageAlt: revision.coverImageAlt,
        authorName: revision.authorName, readingTime: revision.readingTime,
        featured: revision.featured, editorPick: revision.editorPick,
        seoTitle: revision.seoTitle, seoDescription: revision.seoDescription,
        taxonomies: Array.isArray(revision.taxonomies) ? revision.taxonomies : [],
        taxonomySnapshotAvailable: Array.isArray(revision.taxonomies),
      };
    }

    if (grant.contentType === CmsPreviewContentType.GALLERY) {
      const gallery = await this.prisma.cmsGalleryCollection.findFirst({
        where: { id: grant.contentId, organizationId: grant.organizationId, status: { not: CmsGalleryStatus.ARCHIVED } },
        select: { id: true },
      });
      if (!gallery) throw new NotFoundException(unavailable);
      const revision = await this.prisma.cmsGalleryRevision.findFirst({
        where: { id: grant.revisionId, galleryId: grant.contentId, revisionNumber: grant.revisionNumber },
      });
      if (!revision) throw new NotFoundException(unavailable);
      const cover = revision.coverMediaAssetId ? await this.prisma.cmsMediaAsset.findFirst({
        where: { id: revision.coverMediaAssetId, organizationId: grant.organizationId, status: 'PUBLISHED' },
        select: { publicUrl: true, altText: true },
      }) : null;
      return {
        contentType: grant.contentType, revisionId: revision.id, revisionNumber: revision.revisionNumber,
        expiresAt: grant.expiresAt, preview: true,
        content: {
          title: revision.title, slug: revision.slug, description: revision.description,
          category: revision.category, coverMediaAssetId: revision.coverMediaAssetId,
          coverImageUrl: cover?.publicUrl ?? null, coverImageAlt: cover?.altText ?? revision.title,
          featured: revision.featured, items: revision.items,
        },
      };
    }

    if (grant.contentType === CmsPreviewContentType.BANNER) {
      const banner = await this.prisma.cmsBanner.findFirst({
        where: { id: grant.contentId, organizationId: grant.organizationId, status: { not: CmsBannerStatus.ARCHIVED } },
        select: { id: true },
      });
      if (!banner) throw new NotFoundException(unavailable);
      const revision = await this.prisma.cmsBannerRevision.findFirst({
        where: { id: grant.revisionId, bannerId: grant.contentId, revisionNumber: grant.revisionNumber },
      });
      if (!revision || !revision.snapshot || typeof revision.snapshot !== 'object' || Array.isArray(revision.snapshot)) {
        throw new NotFoundException(unavailable);
      }
      return {
        contentType: grant.contentType, revisionId: revision.id, revisionNumber: revision.revisionNumber,
        expiresAt: grant.expiresAt, preview: true, content: revision.snapshot,
      };
    }

    throw new NotFoundException(unavailable);
  }

  private hashToken(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }
}
