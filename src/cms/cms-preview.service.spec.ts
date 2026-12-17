import { NotFoundException } from '@nestjs/common';
import { CmsPreviewContentType } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CmsPreviewService } from './cms-preview.service';

describe('CmsPreviewService', () => {
  let prisma: any;
  let service: CmsPreviewService;

  beforeEach(() => {
    prisma = {
      cmsPage: { findFirst: jest.fn().mockResolvedValue({ id: 'page-1' }) },
      cmsPageRevision: { findFirst: jest.fn().mockResolvedValue({ id: 'page-rev-2', revisionNumber: 2 }) },
      cmsArticle: { findFirst: jest.fn().mockResolvedValue({ id: 'article-1' }) },
      cmsGalleryCollection: { findFirst: jest.fn().mockResolvedValue({ id: 'gallery-1' }) },
      cmsBanner: { findFirst: jest.fn().mockResolvedValue({ id: 'banner-1' }) },
      cmsBannerRevision: { findFirst: jest.fn().mockResolvedValue({ id: 'banner-rev-1', revisionNumber: 1, snapshot: { title: 'KUHRSA', eyebrow: 'Welcome', message: 'Join the community', mediaAssetId: 'media-1', mediaUrl: 'https://media.example/banner.jpg', mediaAlt: 'Students', placement: 'HOMEPAGE_HERO', ctaLabel: 'Register', ctaUrl: '/register' } }) },
      cmsMediaAsset: { findFirst: jest.fn().mockResolvedValue({ publicUrl: 'https://media.example/cover.jpg', altText: 'Gallery cover' }) },
      cmsGalleryRevision: { findFirst: jest.fn().mockResolvedValue({ id: 'gallery-rev-1', revisionNumber: 1, title: 'Community gallery', slug: 'community', description: 'Moments', category: 'Community', coverMediaAssetId: 'media-1', featured: true, items: [{ publicUrl: 'https://media.example/1.jpg' }] }) },
      cmsArticleRevision: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'article-rev-3', revisionNumber: 3, title: 'Draft article',
          slug: 'draft-article', subtitle: null, excerpt: null, introduction: 'Intro',
          body: [{ type: 'paragraph', text: 'Draft body' }], coverImageUrl: '/media/cover.jpg',
          coverImageAlt: 'Cover', authorName: 'KUHRSA', readingTime: '4 min',
          featured: false, editorPick: false, seoTitle: null, seoDescription: null,
          taxonomies: [{ type: 'CATEGORY', name: 'Student Perspectives', slug: 'student-perspectives' }],
        }),
      },
      cmsUniversalPreviewGrant: {
        create: jest.fn().mockImplementation(async ({ data }) => data),
        findFirst: jest.fn(),
      },
      cmsPreviewGrant: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    service = new CmsPreviewService(prisma as PrismaService);
  });

  it('creates a hashed, expiring grant bound to the latest article revision', async () => {
    const result = await service.createGrant('org-1', 'user-1', CmsPreviewContentType.ARTICLE, 'article-1');
    expect(result.contentType).toBe(CmsPreviewContentType.ARTICLE);
    expect(result.revisionId).toBe('article-rev-3');
    expect(result.revisionNumber).toBe(3);
    expect(result.token).toHaveLength(43);
    const persisted = prisma.cmsUniversalPreviewGrant.create.mock.calls[0][0].data;
    expect(persisted.tokenHash).toHaveLength(64);
    expect(persisted.tokenHash).not.toBe(result.token);
    expect(persisted).toMatchObject({
      organizationId: 'org-1', contentId: 'article-1',
      revisionId: 'article-rev-3', revisionNumber: 3, createdByUserId: 'user-1',
    });
    expect(persisted.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it('resolves only the exact granted article revision and returns a presentation-safe projection', async () => {
    const token = 'a'.repeat(43);
    prisma.cmsUniversalPreviewGrant.findFirst.mockResolvedValue({
      contentType: CmsPreviewContentType.ARTICLE, contentId: 'article-1',
      organizationId: 'org-1', revisionId: 'article-rev-3', revisionNumber: 3,
      expiresAt: new Date(Date.now() + 60_000),
    });
    const result = await service.getPreviewByToken(token);
    expect(prisma.cmsArticleRevision.findFirst).toHaveBeenCalledWith({
      where: { id: 'article-rev-3', articleId: 'article-1', revisionNumber: 3 },
    });
    expect(result).toMatchObject({
      contentType: CmsPreviewContentType.ARTICLE,
      revisionId: 'article-rev-3', revisionNumber: 3,
      content: { title: 'Draft article', body: [{ type: 'paragraph', text: 'Draft body' }], taxonomies: [{ type: 'CATEGORY', name: 'Student Perspectives', slug: 'student-perspectives' }], taxonomySnapshotAvailable: true },
    });
    expect(result.content).not.toHaveProperty('changeNote');
    expect(result.content).not.toHaveProperty('createdByUserId');
  });

  it('does not disclose content for invalid or expired grants', async () => {
    prisma.cmsUniversalPreviewGrant.findFirst.mockResolvedValue(null);
    await expect(service.getPreviewByToken('invalid-token')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.cmsArticleRevision.findFirst).not.toHaveBeenCalled();
    expect(prisma.cmsPageRevision.findFirst).not.toHaveBeenCalled();
  });

  it('does not issue a grant for content outside the organization', async () => {
    prisma.cmsArticle.findFirst.mockResolvedValue(null);
    await expect(
      service.createGrant('another-org', 'user-1', CmsPreviewContentType.ARTICLE, 'article-1'),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.cmsUniversalPreviewGrant.create).not.toHaveBeenCalled();
  });

  it('creates a private grant bound to the latest gallery revision', async () => {
    const result = await service.createGrant('org-1', 'user-1', CmsPreviewContentType.GALLERY, 'gallery-1');
    expect(result.contentType).toBe(CmsPreviewContentType.GALLERY);
    expect(result.revisionId).toBe('gallery-rev-1');
    expect(prisma.cmsUniversalPreviewGrant.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ contentType: CmsPreviewContentType.GALLERY, revisionNumber: 1 }),
    }));
  });

  it('resolves the exact gallery revision for a private preview', async () => {
    prisma.cmsUniversalPreviewGrant.findFirst.mockResolvedValue({
      contentType: CmsPreviewContentType.GALLERY, contentId: 'gallery-1', organizationId: 'org-1',
      revisionId: 'gallery-rev-1', revisionNumber: 1, expiresAt: new Date(Date.now() + 60_000),
    });
    const result = await service.getPreviewByToken('g'.repeat(43));
    expect(prisma.cmsGalleryRevision.findFirst).toHaveBeenCalledWith({
      where: { id: 'gallery-rev-1', galleryId: 'gallery-1', revisionNumber: 1 },
    });
    expect(result).toMatchObject({
      contentType: CmsPreviewContentType.GALLERY,
      content: { title: 'Community gallery', coverImageUrl: 'https://media.example/cover.jpg', items: [{ publicUrl: 'https://media.example/1.jpg' }] },
    });
  });


  it('creates a private grant bound to the latest banner revision', async () => {
    const result = await service.createGrant('org-1', 'user-1', CmsPreviewContentType.BANNER, 'banner-1');
    expect(result.contentType).toBe(CmsPreviewContentType.BANNER);
    expect(result.revisionId).toBe('banner-rev-1');
    expect(prisma.cmsUniversalPreviewGrant.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ contentType: CmsPreviewContentType.BANNER, revisionNumber: 1 }),
    }));
  });

  it('resolves the exact banner revision for private preview', async () => {
    prisma.cmsUniversalPreviewGrant.findFirst.mockResolvedValue({
      contentType: CmsPreviewContentType.BANNER, contentId: 'banner-1', organizationId: 'org-1',
      revisionId: 'banner-rev-1', revisionNumber: 1, expiresAt: new Date(Date.now() + 60_000),
    });
    const result = await service.getPreviewByToken('b'.repeat(43));
    expect(prisma.cmsBannerRevision.findFirst).toHaveBeenCalledWith({
      where: { id: 'banner-rev-1', bannerId: 'banner-1', revisionNumber: 1 },
    });
    expect(result).toMatchObject({
      contentType: CmsPreviewContentType.BANNER,
      content: { title: 'KUHRSA', mediaUrl: 'https://media.example/banner.jpg', ctaUrl: '/register' },
    });
  });

});
