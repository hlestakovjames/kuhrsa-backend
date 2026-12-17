import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { CmsMediaStatus } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

type Usage = {
  contentType: 'PAGE' | 'ARTICLE' | 'GALLERY' | 'BANNER';
  contentId: string;
  title: string;
  slug: string;
  revisionNumber: number | null;
  location: 'CURRENT' | 'PUBLISHED_REVISION' | 'HISTORICAL_REVISION';
  blocksArchive: boolean;
};

function containsId(value: unknown, id: string): boolean {
  if (value === id) return true;
  if (Array.isArray(value)) return value.some(item => containsId(item, id));
  if (value && typeof value === 'object') return Object.values(value as Record<string, unknown>).some(item => containsId(item, id));
  return false;
}

function containsUrl(value: unknown, url: string): boolean {
  if (value === url) return true;
  if (Array.isArray(value)) return value.some(item => containsUrl(item, url));
  if (value && typeof value === 'object') return Object.values(value as Record<string, unknown>).some(item => containsUrl(item, url));
  return false;
}

@Injectable()
export class CmsMediaGovernanceService {
  constructor(private readonly prisma: PrismaService) {}

  async getUsage(organizationId: string, mediaId: string) {
    const asset = await this.prisma.cmsMediaAsset.findFirst({
      where: { id: mediaId, organizationId },
      select: { id: true, publicUrl: true, status: true },
    });
    if (!asset) throw new NotFoundException('CMS media asset not found.');
    if (!asset.publicUrl) return { mediaId, usageCount: 0, usages: [] as Usage[] };

    const [pages, pageRevisions, articles, articleRevisions, galleries, galleryRevisions, banners, bannerRevisions] = await Promise.all([
      this.prisma.cmsPage.findMany({
        where: { organizationId, status: { not: 'ARCHIVED' } },
        select: { id: true, title: true, slug: true, status: true, publishedRevisionNumber: true, heroImageUrl: true, sections: true },
      }),
      this.prisma.cmsPageRevision.findMany({
        where: { page: { organizationId } },
        select: { id: true, pageId: true, revisionNumber: true, title: true, slug: true, heroImageUrl: true, sections: true,
          page: { select: { status: true, publishedRevisionNumber: true } } },
      }),
      this.prisma.cmsArticle.findMany({
        where: { organizationId, status: { not: 'ARCHIVED' } },
        select: { id: true, title: true, slug: true, status: true, publishedRevisionNumber: true, coverImageUrl: true, body: true },
      }),
      this.prisma.cmsArticleRevision.findMany({
        where: { article: { organizationId } },
        select: { id: true, articleId: true, revisionNumber: true, title: true, slug: true, coverImageUrl: true, body: true,
          article: { select: { status: true, publishedRevisionNumber: true } } },
      }),
      this.prisma.cmsGalleryCollection.findMany({
        where: { organizationId, status: { not: 'ARCHIVED' }, OR: [{ coverMediaAssetId: mediaId }, { items: { some: { mediaAssetId: mediaId } } }] },
        select: { id: true, title: true, slug: true, status: true, coverMediaAssetId: true,
          items: { select: { mediaAssetId: true } } },
      }),
      this.prisma.cmsGalleryRevision.findMany({
        where: { gallery: { organizationId } },
        select: { id: true, galleryId: true, revisionNumber: true, title: true, slug: true, coverMediaAssetId: true, items: true,
          gallery: { select: { status: true, publishedRevisionNumber: true } } },
      }),
      this.prisma.cmsBanner.findMany({
        where: { organizationId, status: { not: 'ARCHIVED' }, mediaAssetId: mediaId },
        select: { id: true, title: true, placement: true, status: true, publishedRevisionNumber: true },
      }),
      this.prisma.cmsBannerRevision.findMany({
        where: { banner: { organizationId } },
        select: { id: true, bannerId: true, revisionNumber: true, snapshot: true,
          banner: { select: { status: true, publishedRevisionNumber: true } } },
      }),
    ]);

    const usages: Usage[] = [];
    for (const page of pages) {
      if (page.heroImageUrl === asset.publicUrl || containsUrl(page.sections, asset.publicUrl)) {
        usages.push({ contentType: 'PAGE', contentId: page.id, title: page.title, slug: page.slug,
          revisionNumber: null, location: 'CURRENT', blocksArchive: true });
      }
    }
    for (const revision of pageRevisions) {
      if (revision.heroImageUrl === asset.publicUrl || containsUrl(revision.sections, asset.publicUrl)) {
        const published = revision.page.status === 'PUBLISHED' && revision.page.publishedRevisionNumber === revision.revisionNumber;
        usages.push({ contentType: 'PAGE', contentId: revision.pageId, title: revision.title, slug: revision.slug,
          revisionNumber: revision.revisionNumber, location: published ? 'PUBLISHED_REVISION' : 'HISTORICAL_REVISION',
          blocksArchive: published });
      }
    }
    for (const article of articles) {
      if (article.coverImageUrl === asset.publicUrl || containsUrl(article.body, asset.publicUrl)) {
        usages.push({ contentType: 'ARTICLE', contentId: article.id, title: article.title, slug: article.slug,
          revisionNumber: null, location: 'CURRENT', blocksArchive: true });
      }
    }
    for (const revision of articleRevisions) {
      if (revision.coverImageUrl === asset.publicUrl || containsUrl(revision.body, asset.publicUrl)) {
        const published = revision.article.status === 'PUBLISHED' && revision.article.publishedRevisionNumber === revision.revisionNumber;
        usages.push({ contentType: 'ARTICLE', contentId: revision.articleId, title: revision.title, slug: revision.slug,
          revisionNumber: revision.revisionNumber, location: published ? 'PUBLISHED_REVISION' : 'HISTORICAL_REVISION',
          blocksArchive: published });
      }
    }
    for (const gallery of galleries) {
      usages.push({ contentType: 'GALLERY', contentId: gallery.id, title: gallery.title, slug: gallery.slug,
        revisionNumber: null, location: 'CURRENT', blocksArchive: true });
    }
    for (const revision of galleryRevisions) {
      if (revision.coverMediaAssetId === mediaId || containsId(revision.items, mediaId)) {
        const published = revision.gallery.status === 'PUBLISHED' && revision.gallery.publishedRevisionNumber === revision.revisionNumber;
        usages.push({ contentType: 'GALLERY', contentId: revision.galleryId, title: revision.title, slug: revision.slug,
          revisionNumber: revision.revisionNumber, location: published ? 'PUBLISHED_REVISION' : 'HISTORICAL_REVISION',
          blocksArchive: published });
      }
    }
    for (const banner of banners) {
      usages.push({ contentType: 'BANNER', contentId: banner.id, title: banner.title, slug: banner.id,
        revisionNumber: null, location: 'CURRENT', blocksArchive: true });
    }
    for (const revision of bannerRevisions) {
      if (containsId(revision.snapshot, mediaId)) {
        const published = revision.banner.status !== 'ARCHIVED' && revision.banner.publishedRevisionNumber === revision.revisionNumber;
        usages.push({ contentType: 'BANNER', contentId: revision.bannerId, title: 'Banner', slug: revision.bannerId,
          revisionNumber: revision.revisionNumber, location: published ? 'PUBLISHED_REVISION' : 'HISTORICAL_REVISION',
          blocksArchive: published });
      }
    }
    return { mediaId, usageCount: usages.length, blockingUsageCount: usages.filter(item => item.blocksArchive).length, usages };
  }

  async assertCanArchive(organizationId: string, mediaId: string) {
    const usage = await this.getUsage(organizationId, mediaId);
    const blocking = usage.usages.filter(item => item.blocksArchive);
    if (blocking.length) {
      throw new ConflictException({
        message: 'This asset is still referenced by active or published content. Replace the media reference before archiving it.',
        usageCount: blocking.length,
        usages: blocking.map(({ contentType, title, slug, revisionNumber, location }) =>
          ({ contentType, title, slug, revisionNumber, location })),
      });
    }
  }
}
