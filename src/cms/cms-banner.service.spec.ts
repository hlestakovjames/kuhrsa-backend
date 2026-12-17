import { BadRequestException, ConflictException } from '@nestjs/common';
import { CmsBannerPlacement, CmsBannerReviewDecision } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CmsBannerService } from './cms-banner.service';

describe('CmsBannerService', () => {
  let prisma: any;
  let tx: any;
  let service: CmsBannerService;

  beforeEach(() => {
    tx = {
      cmsBanner: {
        create: jest.fn().mockResolvedValue({ id: 'banner-1', title: 'Welcome', status: 'DRAFT' }),
        findFirst: jest.fn(),
        update: jest.fn().mockResolvedValue({ id: 'banner-1', status: 'PUBLISHED', publishedRevisionNumber: 2 }),
      },
      cmsBannerRevision: {
        create: jest.fn().mockResolvedValue({ id: 'banner-rev-1' }),
        aggregate: jest.fn().mockResolvedValue({ _max: { revisionNumber: 1 } }),
        findFirst: jest.fn(),
      },
      cmsBannerReview: { create: jest.fn().mockResolvedValue({ id: 'review-1' }) },
      cmsUniversalPreviewGrant: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    prisma = {
      cmsMediaAsset: { findFirst: jest.fn().mockResolvedValue({ id: 'media-1', fileName: 'hero.jpg', publicUrl: 'https://media.example/hero.jpg', altText: 'Students', kind: 'IMAGE' }) },
      cmsBanner: { findFirst: jest.fn(), findMany: jest.fn() },
      cmsBannerRevision: { findFirst: jest.fn() },
      $transaction: jest.fn(async (callback: (client: any) => Promise<unknown>) => callback(tx)),
    };
    service = new CmsBannerService(prisma as PrismaService);
  });

  it('creates a draft and stores a revision snapshot with published media metadata', async () => {
    const result = await service.create('org-1', 'user-1', {
      title: 'Welcome', eyebrow: 'KUHRSA', message: 'Join our community',
      mediaAssetId: 'media-1', placement: CmsBannerPlacement.HOMEPAGE_HERO,
      ctaLabel: 'Register', ctaUrl: '/register',
    });
    expect(result.status).toBe('DRAFT');
    expect(tx.cmsBannerRevision.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        bannerId: 'banner-1', revisionNumber: 1,
        snapshot: expect.objectContaining({ mediaUrl: 'https://media.example/hero.jpg', ctaUrl: '/register' }),
      }),
    }));
  });

  it('rejects media outside the organization or unpublished images', async () => {
    prisma.cmsMediaAsset.findFirst.mockResolvedValue(null);
    await expect(service.create('org-1', 'user-1', {
      title: 'Welcome', message: 'Join', mediaAssetId: 'foreign-media',
      placement: CmsBannerPlacement.HOMEPAGE_HERO,
    })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('preserves the published revision pointer when editing a live banner', async () => {
    prisma.cmsBanner.findFirst.mockResolvedValue({
      id: 'banner-1', organizationId: 'org-1', title: 'Old title', eyebrow: null, message: 'Old message',
      mediaAssetId: 'media-1', placement: CmsBannerPlacement.HOMEPAGE_HERO, ctaLabel: null, ctaUrl: null,
      priority: 0, startAt: null, endAt: null, status: 'PUBLISHED', publishedRevisionNumber: 1,
    });
    tx.cmsBanner.update.mockResolvedValue({ id: 'banner-1', status: 'DRAFT', publishedRevisionNumber: 1 });
    await service.update('org-1', 'user-1', 'banner-1', { title: 'Updated title' });
    const update = tx.cmsBanner.update.mock.calls[0][0];
    expect(update.data.status).toBe('DRAFT');
    expect(update.data).not.toHaveProperty('publishedRevisionNumber');
    expect(tx.cmsBannerRevision.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ revisionNumber: 2 }),
    }));
  });

  it('publishes only the approved latest revision', async () => {
    tx.cmsBanner.findFirst.mockResolvedValue({ id: 'banner-1', status: 'APPROVED', approvedRevisionNumber: 2 });
    tx.cmsBannerRevision.findFirst.mockResolvedValue({ revisionNumber: 2, snapshot: { startAt: null, endAt: null } });
    tx.cmsBannerRevision.aggregate.mockResolvedValue({ _max: { revisionNumber: 2 } });
    const result = await service.publish('org-1', 'publisher-1', 'banner-1');
    expect(result.publishedRevisionNumber).toBe(2);
  });

  it('rejects publishing when the approved revision is stale', async () => {
    tx.cmsBanner.findFirst.mockResolvedValue({ id: 'banner-1', status: 'APPROVED', approvedRevisionNumber: 1 });
    tx.cmsBannerRevision.findFirst.mockResolvedValue({ revisionNumber: 1, snapshot: { startAt: null, endAt: null } });
    tx.cmsBannerRevision.aggregate.mockResolvedValue({ _max: { revisionNumber: 2 } });
    await expect(service.publish('org-1', 'publisher-1', 'banner-1')).rejects.toBeInstanceOf(ConflictException);
  });

  it('delivers only active published banner revision snapshots', async () => {
    prisma.cmsBanner.findMany.mockResolvedValue([{ id: 'banner-1', publishedRevisionNumber: 2, publishedAt: new Date() }]);
    prisma.cmsBannerRevision.findFirst.mockResolvedValue({
      snapshot: { title: 'Welcome', message: 'Join', mediaUrl: 'https://media.example/hero.jpg',
        placement: 'HOMEPAGE_HERO', priority: 3, startAt: null, endAt: null },
    });
    const result = await service.publicList('KUHRSA', CmsBannerPlacement.HOMEPAGE_HERO);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({ title: 'Welcome', image: 'https://media.example/hero.jpg', placement: 'HOMEPAGE_HERO' });
  });
});
