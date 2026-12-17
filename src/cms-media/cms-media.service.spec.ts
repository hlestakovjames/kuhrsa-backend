import { BadRequestException } from '@nestjs/common';
import { CmsMediaStatus } from '../../generated/prisma/client';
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
        findFirst: jest.fn(),
        create: jest.fn().mockResolvedValue({ id: 'asset-1', status: CmsMediaStatus.PENDING_UPLOAD }),
        update: jest.fn().mockResolvedValue({ id: 'asset-1', status: CmsMediaStatus.DRAFT }),
      },
      auditLog: { create: jest.fn().mockResolvedValue({ id: 'audit-1' }) },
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

  it('rejects unsupported image formats before creating an asset', async () => {
    await expect(service.createUploadIntent('org-1', 'user-1', {
      fileName: 'graphic.svg', contentType: 'image/svg+xml', sizeBytes: 200,
    })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.cmsMediaAsset.create).not.toHaveBeenCalled();
  });

  it('creates a private upload intent scoped to the organization and uploader', async () => {
    const result = await service.createUploadIntent('org-1', 'user-1', {
      fileName: 'team-photo.jpg', contentType: 'image/jpeg', sizeBytes: 4,
      altText: 'KUHRSA team',
    });
    expect(result.uploadUrl).toBe('https://storage.example/upload');
    expect(prisma.cmsMediaAsset.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        organizationId: 'org-1',
        uploadedByUserId: 'user-1',
        status: CmsMediaStatus.PENDING_UPLOAD,
        stagingObjectKey: expect.stringContaining('cms-media/org-1/'),
      }),
    }));
  });

  it('verifies the object and image signature before moving an upload to draft', async () => {
    prisma.cmsMediaAsset.findFirst.mockResolvedValue({
      id: 'asset-1', organizationId: 'org-1', uploadedByUserId: 'user-1',
      stagingObjectKey: 'cms-media/org-1/asset-1/photo.jpg',
      sizeBytes: 4, contentType: 'image/jpeg', status: CmsMediaStatus.PENDING_UPLOAD,
    });
    await service.completeUpload('org-1', 'user-1', 'asset-1');
    expect(storage.verifyUpload).toHaveBeenCalled();
    expect(prisma.cmsMediaAsset.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'asset-1' },
      data: expect.objectContaining({ status: CmsMediaStatus.DRAFT, checksumSha256: expect.any(String) }),
    }));
  });

  it('promotes verified draft media to a new public object and audits the publication', async () => {
    prisma.cmsMediaAsset.findFirst.mockResolvedValue({
      id: 'asset-1', organizationId: 'org-1', uploadedByUserId: 'user-1',
      fileName: 'team-photo.jpg', contentType: 'image/jpeg',
      stagingObjectKey: 'cms-media/org-1/asset-1/team-photo.jpg',
      status: CmsMediaStatus.DRAFT, publicObjectKey: null,
    });
    prisma.cmsMediaAsset.update.mockResolvedValue({
      id: 'asset-1', status: CmsMediaStatus.PUBLISHED,
      publicUrl: 'https://storage.example/kuhrsa-public-media/images/asset-1.jpg',
    });
    await service.publish('org-1', 'user-1', 'asset-1');
    expect(storage.promoteToPublic).toHaveBeenCalled();
    expect(prisma.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ organizationId: 'org-1', actorUserId: 'user-1', entityType: 'CmsMediaAsset' }),
    }));
  });

  it('retains published object URLs when archiving assets referenced by page revisions', async () => {
    prisma.cmsMediaAsset.findFirst.mockResolvedValue({
      id: 'asset-1', organizationId: 'org-1', status: CmsMediaStatus.PUBLISHED,
      fileName: 'team-photo.jpg', stagingObjectKey: 'cms-media/org-1/asset-1/team-photo.jpg',
      publicObjectKey: 'images/org-1/asset-1/team-photo.jpg',
    });
    prisma.cmsMediaAsset.update.mockResolvedValue({ id: 'asset-1', status: CmsMediaStatus.ARCHIVED });
    await service.archive('org-1', 'user-1', 'asset-1');
    expect(storage.delete).not.toHaveBeenCalled();
    expect(prisma.auditLog.create).toHaveBeenCalled();
  });
});
