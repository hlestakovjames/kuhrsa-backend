import { BadRequestException } from '@nestjs/common';
import { CmsMediaKind, CmsMediaStatus } from '../../generated/prisma/client';
import { CmsMediaService } from './cms-media.service';
import { CmsMediaStorageService } from './cms-media-storage.service';
import { PrismaService } from '../prisma/prisma.service';

describe('CmsMediaService', () => {
  let prisma: any;
  let storage: any;
  let service: CmsMediaService;

  beforeEach(() => {
    prisma = {
      cmsMediaAsset: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
        findFirst: jest.fn(),
        create: jest.fn().mockResolvedValue({ id: 'asset-1', status: CmsMediaStatus.PENDING_UPLOAD }),
        update: jest.fn().mockResolvedValue({ id: 'asset-1', status: CmsMediaStatus.DRAFT }),
      },
      auditLog: { create: jest.fn().mockResolvedValue({ id: 'audit-1' }) },
      $queryRaw: jest.fn().mockResolvedValue([]),
    };
    storage = {
      ensureStagingCors: jest.fn().mockResolvedValue(undefined),
      uploadUrl: jest.fn().mockReturnValue('https://storage.example/upload'),
      stagingBucket: jest.fn().mockReturnValue('kuhrsa-media-staging'),
      publicBucket: jest.fn().mockReturnValue('kuhrsa-public-media'),
      verifyUpload: jest.fn().mockResolvedValue(undefined),
      read: jest.fn().mockResolvedValue(Buffer.from([0xff, 0xd8, 0xff, 0x00])),
      promoteToPublic: jest.fn().mockResolvedValue('https://storage.example/kuhrsa-public-media/images/asset-1.jpg'),
      delete: jest.fn().mockResolvedValue(undefined),
    };
    service = new CmsMediaService(prisma as PrismaService, storage as CmsMediaStorageService);
  });

  it('rejects unsupported formats before creating an asset', async () => {
    await expect(service.createUploadIntent('org-1', 'user-1', {
      fileName: 'graphic.svg', contentType: 'image/svg+xml', sizeBytes: 200,
    })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.cmsMediaAsset.create).not.toHaveBeenCalled();
  });

  it('creates a private image upload intent scoped to the organization and uploader', async () => {
    const result = await service.createUploadIntent('org-1', 'user-1', {
      fileName: 'team-photo.jpg', contentType: 'image/jpeg', sizeBytes: 4,
      altText: 'KUHRSA team', licenseName: 'KUHRSA-owned', rightsHolder: 'KUHRSA',
    });
    expect(result.uploadUrl).toBe('https://storage.example/upload');
    expect(prisma.cmsMediaAsset.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        organizationId: 'org-1', uploadedByUserId: 'user-1',
        status: CmsMediaStatus.PENDING_UPLOAD, kind: CmsMediaKind.IMAGE,
        licenseName: 'KUHRSA-owned', rightsHolder: 'KUHRSA',
        stagingObjectKey: expect.stringContaining('cms-media/org-1/'),
      }),
    }));
  });

  it('creates a private video upload intent with a bounded duration and video metadata', async () => {
    await service.createUploadIntent('org-1', 'user-1', {
      fileName: 'orientation.mp4', contentType: 'video/mp4', sizeBytes: 1024,
      durationSeconds: 95, caption: 'Student orientation',
    });
    expect(prisma.cmsMediaAsset.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        kind: CmsMediaKind.VIDEO, durationSeconds: 95,
        contentType: 'video/mp4', status: CmsMediaStatus.PENDING_UPLOAD,
      }),
    }));
  });

  it('rejects video uploads above the 100 MB limit', async () => {
    await expect(service.createUploadIntent('org-1', 'user-1', {
      fileName: 'oversized.mp4', contentType: 'video/mp4', sizeBytes: 100 * 1024 * 1024 + 1,
    })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.cmsMediaAsset.create).not.toHaveBeenCalled();
  });

  it('verifies the uploaded MP4 signature before moving the video to draft', async () => {
    const mp4 = Buffer.alloc(16);
    mp4.write('ftyp', 4, 'ascii');
    mp4.write('isom', 8, 'ascii');
    storage.read.mockResolvedValue(mp4);
    prisma.cmsMediaAsset.findFirst.mockResolvedValue({
      id: 'asset-1', organizationId: 'org-1', uploadedByUserId: 'user-1',
      stagingObjectKey: 'cms-media/org-1/asset-1/orientation.mp4',
      sizeBytes: mp4.length, contentType: 'video/mp4', kind: CmsMediaKind.VIDEO,
      status: CmsMediaStatus.PENDING_UPLOAD,
    });
    await service.completeUpload('org-1', 'user-1', 'asset-1');
    expect(storage.read).toHaveBeenCalledWith('kuhrsa-media-staging', 'cms-media/org-1/asset-1/orientation.mp4', 100 * 1024 * 1024);
    expect(prisma.cmsMediaAsset.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'asset-1' },
      data: expect.objectContaining({ status: CmsMediaStatus.DRAFT, checksumSha256: expect.any(String) }),
    }));
  });

  it('rejects mismatched video signatures and marks the upload rejected', async () => {
    storage.read.mockResolvedValue(Buffer.from('not a video'));
    prisma.cmsMediaAsset.findFirst.mockResolvedValue({
      id: 'asset-1', organizationId: 'org-1', uploadedByUserId: 'user-1',
      stagingObjectKey: 'cms-media/org-1/asset-1/fake.mp4',
      sizeBytes: 11, contentType: 'video/mp4', kind: CmsMediaKind.VIDEO,
      status: CmsMediaStatus.PENDING_UPLOAD,
    });
    await expect(service.completeUpload('org-1', 'user-1', 'asset-1')).rejects.toBeInstanceOf(BadRequestException);
    expect(storage.delete).toHaveBeenCalled();
    expect(prisma.cmsMediaAsset.update).toHaveBeenCalledWith(expect.objectContaining({
      data: { status: CmsMediaStatus.REJECTED },
    }));
  });

  it('returns organization-scoped searchable media with pagination metadata', async () => {
    await service.list('org-1', { search: 'orientation', kind: 'VIDEO', page: '2', pageSize: '12' });
    expect(prisma.cmsMediaAsset.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        organizationId: 'org-1', kind: CmsMediaKind.VIDEO,
        OR: expect.arrayContaining([{ fileName: { contains: 'orientation', mode: 'insensitive' } }]),
      }),
      skip: 12, take: 12,
    }));
    expect(prisma.cmsMediaAsset.count).toHaveBeenCalled();
  });

  it('promotes verified draft media to a public object and audits publication', async () => {
    prisma.cmsMediaAsset.findFirst.mockResolvedValue({
      id: 'asset-1', organizationId: 'org-1', fileName: 'orientation.mp4',
      contentType: 'video/mp4', kind: CmsMediaKind.VIDEO,
      stagingObjectKey: 'cms-media/org-1/asset-1/orientation.mp4',
      status: CmsMediaStatus.DRAFT, publicObjectKey: null,
    });
    prisma.cmsMediaAsset.update.mockResolvedValue({
      id: 'asset-1', status: CmsMediaStatus.PUBLISHED,
      publicUrl: 'https://storage.example/kuhrsa-public-media/videos/asset-1.mp4',
    });
    await service.publish('org-1', 'user-1', 'asset-1');
    expect(storage.promoteToPublic).toHaveBeenCalledWith(
      'cms-media/org-1/asset-1/orientation.mp4',
      expect.stringContaining('videos/org-1/asset-1/'),
      'video/mp4',
      100 * 1024 * 1024,
    );
    expect(prisma.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ organizationId: 'org-1', actorUserId: 'user-1', entityType: 'CmsMediaAsset' }),
    }));
  });

  it('returns published page and article references for a media asset', async () => {
    prisma.cmsMediaAsset.findFirst.mockResolvedValue({
      id: 'asset-1', publicUrl: 'https://media.example/team.jpg', status: CmsMediaStatus.PUBLISHED,
    });
    prisma.$queryRaw.mockResolvedValue([
      { contentType: 'PAGE', contentId: 'page-1', title: 'About KUHRSA', slug: 'about' },
      { contentType: 'ARTICLE', contentId: 'article-1', title: 'Campus highlights', slug: 'campus-highlights' },
    ]);
    const result = await service.usage('org-1', 'asset-1');
    expect(result.total).toBe(2);
    expect(result.references).toHaveLength(2);
    expect(prisma.$queryRaw).toHaveBeenCalled();
  });

  it('returns no references for a private draft media asset', async () => {
    prisma.cmsMediaAsset.findFirst.mockResolvedValue({
      id: 'asset-1', publicUrl: null, status: CmsMediaStatus.DRAFT,
    });
    const result = await service.usage('org-1', 'asset-1');
    expect(result).toEqual({ assetId: 'asset-1', total: 0, references: [] });
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('retains published object URLs when archiving assets referenced by published content', async () => {
    prisma.cmsMediaAsset.findFirst.mockResolvedValue({
      id: 'asset-1', organizationId: 'org-1', status: CmsMediaStatus.PUBLISHED,
      kind: CmsMediaKind.IMAGE, fileName: 'team-photo.jpg',
      stagingObjectKey: 'cms-media/org-1/asset-1/team-photo.jpg',
      publicObjectKey: 'images/org-1/asset-1/team-photo.jpg',
    });
    prisma.cmsMediaAsset.update.mockResolvedValue({ id: 'asset-1', status: CmsMediaStatus.ARCHIVED });
    await service.archive('org-1', 'user-1', 'asset-1');
    expect(storage.delete).not.toHaveBeenCalled();
    expect(prisma.auditLog.create).toHaveBeenCalled();
  });
});
