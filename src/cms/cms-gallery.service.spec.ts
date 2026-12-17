import { BadRequestException } from '@nestjs/common';
import { CmsGalleryService } from './cms-gallery.service';
import { PrismaService } from '../prisma/prisma.service';

describe('CmsGalleryService', () => {
  let prisma: any;
  let tx: any;
  let service: CmsGalleryService;

  beforeEach(() => {
    tx = {
      cmsGalleryCollection: { create: jest.fn().mockResolvedValue({
        id: 'gallery-1', title: 'Community', slug: 'community', description: 'Community album',
        category: 'Community', coverMediaAssetId: 'media-1', featured: true, status: 'DRAFT',
      }) },
      cmsGalleryItem: { createMany: jest.fn().mockResolvedValue({ count: 1 }) },
      cmsGalleryRevision: { create: jest.fn().mockResolvedValue({ id: 'revision-1' }) },
      auditLog: { create: jest.fn().mockResolvedValue({ id: 'audit-1' }) },
    };
    prisma = {
      cmsMediaAsset: { findMany: jest.fn().mockResolvedValue([
        { id: 'media-1', fileName: 'cover.jpg', kind: 'IMAGE', publicUrl: 'https://media.example/cover.jpg', altText: 'Cover' },
        { id: 'media-2', fileName: 'clip.mp4', kind: 'VIDEO', publicUrl: 'https://media.example/clip.mp4', altText: null },
      ]) },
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
});
