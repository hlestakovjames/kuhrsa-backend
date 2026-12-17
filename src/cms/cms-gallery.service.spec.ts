import { BadRequestException, ConflictException } from '@nestjs/common';
import { CmsGalleryReviewDecision } from '../../generated/prisma/client';
import { CmsGalleryService } from './cms-gallery.service';
import { PrismaService } from '../prisma/prisma.service';

describe('CmsGalleryService', () => {
  let prisma: any;
  let tx: any;
  let service: CmsGalleryService;

  beforeEach(() => {
    tx = {
      cmsGalleryCollection: { findFirst: jest.fn(), update: jest.fn(), create: jest.fn().mockResolvedValue({
        id: 'gallery-1', title: 'Community', slug: 'community', description: 'Community album',
        category: 'Community', coverMediaAssetId: 'media-1', featured: true, status: 'DRAFT',
      }) },
      cmsGalleryItem: { createMany: jest.fn().mockResolvedValue({ count: 1 }) },
      cmsGalleryRevision: { create: jest.fn().mockResolvedValue({ id: 'revision-1' }), aggregate: jest.fn(), findFirst: jest.fn() },
      cmsGalleryReview: { create: jest.fn().mockResolvedValue({ id: 'review-1' }) },
      cmsUniversalPreviewGrant: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
      auditLog: { create: jest.fn().mockResolvedValue({ id: 'audit-1' }) },
    };
    prisma = {
      cmsMediaAsset: { findFirst: jest.fn().mockResolvedValue(null), findMany: jest.fn().mockResolvedValue([
        { id: 'media-1', fileName: 'cover.jpg', kind: 'IMAGE', publicUrl: 'https://media.example/cover.jpg', altText: 'Cover' },
        { id: 'media-2', fileName: 'clip.mp4', kind: 'VIDEO', publicUrl: 'https://media.example/clip.mp4', altText: null },
      ]) },
      cmsGalleryCollection: { findMany: jest.fn().mockResolvedValue([{ id: 'gallery-1', publishedRevisionNumber: 1, publishedAt: new Date() }]) },
      cmsGalleryRevision: { findFirst: jest.fn().mockResolvedValue({ title: 'Community', slug: 'community', description: 'Moments', category: 'Community', coverMediaAssetId: null, featured: true, items: [{ mediaAssetId: 'media-1', kind: 'IMAGE', publicUrl: 'https://media.example/cover.jpg', caption: null, altText: 'Cover' }] }) },
      $transaction: jest.fn(async (callback: (client: any) => Promise<unknown>) => callback(tx)),
    };
    service = new CmsGalleryService(prisma as PrismaService);
  });

  it('creates a draft with ordered media references and a revision snapshot', async () => {
    const result = await service.create('org-1', 'user-1', {
      title: 'Community', slug: 'community', description: 'Community album', category: 'Community',
      coverMediaAssetId: 'media-1', featured: true,
      items: [{ mediaAssetId: 'media-2', caption: 'A short clip' }],
    });
    expect(result.id).toBe('gallery-1');
    expect(prisma.cmsMediaAsset.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ organizationId: 'org-1', status: 'PUBLISHED' }),
    }));
    expect(tx.cmsGalleryItem.createMany).toHaveBeenCalledWith({
      data: [{ galleryId: 'gallery-1', mediaAssetId: 'media-2', position: 0, caption: 'A short clip', altText: null }],
    });
    expect(tx.cmsGalleryRevision.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ galleryId: 'gallery-1', revisionNumber: 1 }),
    }));
    expect(tx.auditLog.create).toHaveBeenCalled();
  });

  it('rejects duplicate media references before creating a gallery', async () => {
    await expect(service.create('org-1', 'user-1', {
      title: 'Community', slug: 'community',
      items: [{ mediaAssetId: 'media-1' }, { mediaAssetId: 'media-1' }],
    })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects media assets that are not available to the organization', async () => {
    prisma.cmsMediaAsset.findMany.mockResolvedValue([]);
    await expect(service.create('org-1', 'user-1', {
      title: 'Community', slug: 'community', items: [{ mediaAssetId: 'foreign-media' }],
    })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('submits a saved draft revision for review and revokes its preview grants', async () => {
    tx.cmsGalleryCollection.findFirst.mockResolvedValue({ id: 'gallery-1', status: 'DRAFT' });
    tx.cmsGalleryRevision.aggregate.mockResolvedValue({ _max: { revisionNumber: 2 } });
    tx.cmsGalleryCollection.update.mockResolvedValue({ id: 'gallery-1', status: 'IN_REVIEW' });
    const result = await service.submitForReview('org-1', 'user-1', 'gallery-1');
    expect(result.status).toBe('IN_REVIEW');
    expect(tx.cmsUniversalPreviewGrant.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ contentType: 'GALLERY', contentId: 'gallery-1' }),
    }));
  });

  it('records an approval against the exact latest revision', async () => {
    tx.cmsGalleryCollection.findFirst.mockResolvedValue({ id: 'gallery-1', status: 'IN_REVIEW' });
    tx.cmsGalleryRevision.aggregate.mockResolvedValue({ _max: { revisionNumber: 2 } });
    tx.cmsGalleryCollection.update.mockResolvedValue({ id: 'gallery-1', status: 'APPROVED', approvedRevisionNumber: 2 });
    const result = await service.review('org-1', 'reviewer-1', 'gallery-1', CmsGalleryReviewDecision.APPROVED, 'Looks good');
    expect(tx.cmsGalleryReview.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ galleryId: 'gallery-1', revisionNumber: 2, decision: CmsGalleryReviewDecision.APPROVED }),
    }));
    expect(result.gallery.approvedRevisionNumber).toBe(2);
  });

  it('publishes only the approved latest revision and requires media items', async () => {
    tx.cmsGalleryCollection.findFirst.mockResolvedValue({ id: 'gallery-1', status: 'APPROVED', approvedRevisionNumber: 2 });
    tx.cmsGalleryRevision.findFirst.mockResolvedValue({ revisionNumber: 2, items: [{ mediaAssetId: 'media-1' }] });
    tx.cmsGalleryRevision.aggregate.mockResolvedValue({ _max: { revisionNumber: 2 } });
    tx.cmsGalleryCollection.update.mockResolvedValue({ id: 'gallery-1', status: 'PUBLISHED', publishedRevisionNumber: 2 });
    const result = await service.publish('org-1', 'publisher-1', 'gallery-1');
    expect(result.publishedRevisionNumber).toBe(2);
  });

  it('rejects publishing when the approved revision is no longer latest', async () => {
    tx.cmsGalleryCollection.findFirst.mockResolvedValue({ id: 'gallery-1', status: 'APPROVED', approvedRevisionNumber: 1 });
    tx.cmsGalleryRevision.findFirst.mockResolvedValue({ revisionNumber: 1, items: [{ mediaAssetId: 'media-1' }] });
    tx.cmsGalleryRevision.aggregate.mockResolvedValue({ _max: { revisionNumber: 2 } });
    await expect(service.publish('org-1', 'publisher-1', 'gallery-1')).rejects.toBeInstanceOf(ConflictException);
  });

});
