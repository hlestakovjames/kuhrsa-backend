import { ConflictException } from '@nestjs/common';
import { createHash } from 'crypto';
import { CmsService } from './cms.service';
import { PrismaService } from '../prisma/prisma.service';

describe('CmsService editorial workflow', () => {
  let prisma: any;
  let service: CmsService;

  beforeEach(() => {
    prisma = {
      cmsPage: { findFirst: jest.fn(), update: jest.fn() },
      cmsPageRevision: { aggregate: jest.fn(), findFirst: jest.fn() },
      cmsPreviewGrant: { findFirst: jest.fn(), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      cmsUniversalPreviewGrant: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
      cmsPageReview: { create: jest.fn() },
      auditLog: { create: jest.fn() },
      $transaction: jest.fn(async (callback) => callback(prisma)),
    };
    service = new CmsService(prisma as PrismaService);
  });

  it('serves the pinned published revision even when a newer draft is being edited', async () => {
    prisma.cmsPage.findFirst.mockResolvedValue({
      id: 'page-1', publishedRevisionNumber: 2, publishedAt: new Date(),
    });
    prisma.cmsPageRevision.findFirst.mockResolvedValue({
      title: 'Published title', slug: 'about-kuhrsa', introduction: null,
      sections: [], seoTitle: null, seoDescription: null,
    });

    const result = await service.getPublishedPage('KUHRSA', 'about-kuhrsa');

    expect(prisma.cmsPage.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        publishedSlug: 'about-kuhrsa',
        publishedRevisionNumber: { not: null },
        organization: { code: 'KUHRSA' },
      }),
    }));
    expect(prisma.cmsPageRevision.findFirst).toHaveBeenCalledWith({
      where: { pageId: 'page-1', revisionNumber: 2 },
    });
    expect(result.title).toBe('Published title');
  });

  it('resolves only the exact revision attached to a valid hashed preview grant', async () => {
    const token = 'ephemeral-preview-token';
    const expiresAt = new Date(Date.now() + 60_000);
    prisma.cmsPreviewGrant.findFirst.mockResolvedValue({
      pageId: 'page-1', revisionNumber: 3, expiresAt,
    });
    prisma.cmsPageRevision.findFirst.mockResolvedValue({
      title: 'Preview title', slug: 'preview-page', revisionNumber: 3, introduction: 'Intro',
      sections: [], seoTitle: null, seoDescription: null,
    });

    const result = await service.getPreviewByToken(token);

    expect(prisma.cmsPreviewGrant.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        tokenHash: createHash('sha256').update(token).digest('hex'),
        revokedAt: null,
        expiresAt: { gt: expect.any(Date) },
      }),
    }));
    expect(prisma.cmsPageRevision.findFirst).toHaveBeenCalledWith({
      where: { pageId: 'page-1', revisionNumber: 3 },
    });
    expect(result.preview).toBe(true);
    expect(result.revisionNumber).toBe(3);
  });

  it('refuses to publish a page that has not been approved', async () => {
    prisma.cmsPage.findFirst.mockResolvedValue({
      id: 'page-1', status: 'DRAFT', approvedRevisionNumber: null,
    });

    await expect(service.publishPage('org-1', 'publisher-1', 'page-1'))
      .rejects.toBeInstanceOf(ConflictException);
    expect(prisma.cmsPage.update).not.toHaveBeenCalled();
  });

  it('refuses to publish if the approved revision is no longer current', async () => {
    prisma.cmsPage.findFirst.mockResolvedValue({
      id: 'page-1', status: 'APPROVED', approvedRevisionNumber: 2,
    });
    prisma.cmsPageRevision.aggregate.mockResolvedValue({ _max: { revisionNumber: 3 } });

    await expect(service.publishPage('org-1', 'publisher-1', 'page-1'))
      .rejects.toBeInstanceOf(ConflictException);
    expect(prisma.cmsPage.update).not.toHaveBeenCalled();
  });

  it('prevents publication when another live page already owns the public slug', async () => {
    prisma.cmsPage.findFirst
      .mockResolvedValueOnce({ id: 'page-1', slug: 'about-kuhrsa', status: 'APPROVED', approvedRevisionNumber: 2 })
      .mockResolvedValueOnce({ id: 'page-2' });
    prisma.cmsPageRevision.aggregate.mockResolvedValue({ _max: { revisionNumber: 2 } });

    await expect(service.publishPage('org-1', 'publisher-1', 'page-1'))
      .rejects.toBeInstanceOf(ConflictException);
    expect(prisma.cmsPage.update).not.toHaveBeenCalled();
  });

  it('publishes only the approved revision and records the publisher', async () => {
    const publishedAt = new Date();
    prisma.cmsPage.findFirst
      .mockResolvedValueOnce({ id: 'page-1', slug: 'about-kuhrsa', status: 'APPROVED', approvedRevisionNumber: 2 })
      .mockResolvedValueOnce(null);
    prisma.cmsPageRevision.aggregate.mockResolvedValue({ _max: { revisionNumber: 2 } });
    prisma.cmsPage.update.mockResolvedValue({
      id: 'page-1', status: 'PUBLISHED', publishedRevisionNumber: 2, publishedAt,
    });

    const result = await service.publishPage('org-1', 'publisher-1', 'page-1');

    expect(prisma.cmsPage.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        status: 'PUBLISHED',
        publishedRevisionNumber: 2,
        publishedSlug: 'about-kuhrsa',
        publishedByUserId: 'publisher-1',
      }),
    }));
    expect(prisma.cmsPreviewGrant.updateMany).toHaveBeenCalled();
    expect(prisma.auditLog.create).toHaveBeenCalled();
    expect(result.publishedRevisionNumber).toBe(2);
  });
});
