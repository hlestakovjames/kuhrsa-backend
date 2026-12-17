import { ConflictException } from '@nestjs/common';
import { CmsMediaGovernanceService } from './cms-media-governance.service';
import { PrismaService } from '../prisma/prisma.service';

describe('CmsMediaGovernanceService', () => {
  let prisma: any;
  let service: CmsMediaGovernanceService;

  beforeEach(() => {
    prisma = {
      cmsMediaAsset: { findFirst: jest.fn().mockResolvedValue({ id: 'media-1', publicUrl: 'https://media.example/photo.jpg' }) },
      cmsPage: { findMany: jest.fn().mockResolvedValue([]) },
      cmsPageRevision: { findMany: jest.fn().mockResolvedValue([]) },
      cmsArticle: { findMany: jest.fn().mockResolvedValue([]) },
      cmsArticleRevision: { findMany: jest.fn().mockResolvedValue([]) },
      cmsGalleryCollection: { findMany: jest.fn().mockResolvedValue([]) },
      cmsGalleryRevision: { findMany: jest.fn().mockResolvedValue([]) },
      cmsBanner: { findMany: jest.fn().mockResolvedValue([]) },
      cmsBannerRevision: { findMany: jest.fn().mockResolvedValue([]) },
    };
    service = new CmsMediaGovernanceService(prisma as PrismaService);
  });

  it('finds references in page section JSON and current article bodies', async () => {
    prisma.cmsPage.findMany.mockResolvedValue([{
      id: 'page-1', title: 'About', slug: 'about', status: 'DRAFT',
      heroImageUrl: null, sections: [{ image: 'https://media.example/photo.jpg' }],
    }]);
    prisma.cmsArticle.findMany.mockResolvedValue([{
      id: 'article-1', title: 'News', slug: 'news', status: 'DRAFT',
      coverImageUrl: null, body: [{ media: { url: 'https://media.example/photo.jpg' } }],
    }]);
    const result = await service.getUsage('org-1', 'media-1');
    expect(result.usageCount).toBe(2);
    expect(result.blockingUsageCount).toBe(2);
  });

  it('blocks archiving when a published revision references the asset', async () => {
    prisma.cmsArticleRevision.findMany.mockResolvedValue([{
      articleId: 'article-1', revisionNumber: 3, title: 'Published story', slug: 'published-story',
      coverImageUrl: 'https://media.example/photo.jpg', body: [],
      article: { status: 'PUBLISHED', publishedRevisionNumber: 3 },
    }]);
    await expect(service.assertCanArchive('org-1', 'media-1')).rejects.toBeInstanceOf(ConflictException);
  });

  it('allows archiving when only an old, unpublished revision references the asset', async () => {
    prisma.cmsPageRevision.findMany.mockResolvedValue([{
      pageId: 'page-1', revisionNumber: 1, title: 'Old draft', slug: 'old-draft',
      heroImageUrl: 'https://media.example/photo.jpg', sections: [],
      page: { status: 'PUBLISHED', publishedRevisionNumber: 2 },
    }]);
    await expect(service.assertCanArchive('org-1', 'media-1')).resolves.toBeUndefined();
  });

  it('blocks archiving when a current gallery uses the media asset', async () => {
    prisma.cmsGalleryCollection.findMany.mockResolvedValue([{
      id: 'gallery-1', title: 'Community', slug: 'community', status: 'DRAFT',
      coverMediaAssetId: null, items: [{ mediaAssetId: 'media-1' }],
    }]);
    const result = await service.getUsage('org-1', 'media-1');
    expect(result.usageCount).toBe(1);
    expect(result.blockingUsageCount).toBe(1);
    expect(result.usages[0]).toMatchObject({ contentType: 'GALLERY', contentId: 'gallery-1', blocksArchive: true });
    await expect(service.assertCanArchive('org-1', 'media-1')).rejects.toBeInstanceOf(ConflictException);
  });

  it('does not reveal assets outside the organization', async () => {
    prisma.cmsMediaAsset.findFirst.mockResolvedValue(null);
    await expect(service.getUsage('other-org', 'media-1')).rejects.toMatchObject({ status: 404 });
  });

  it('blocks archiving when a published banner revision references the asset', async () => {
    prisma.cmsBannerRevision.findMany.mockResolvedValue([{
      bannerId: 'banner-1', revisionNumber: 2,
      snapshot: { mediaAssetId: 'media-1', mediaUrl: 'https://media.example/photo.jpg' },
      banner: { status: 'PUBLISHED', publishedRevisionNumber: 2 },
    }]);
    const result = await service.getUsage('org-1', 'media-1');
    expect(result.usages).toContainEqual(expect.objectContaining({
      contentType: 'BANNER', contentId: 'banner-1', revisionNumber: 2,
      location: 'PUBLISHED_REVISION', blocksArchive: true,
    }));
    await expect(service.assertCanArchive('org-1', 'media-1')).rejects.toBeInstanceOf(ConflictException);
  });

});
