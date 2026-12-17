import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { PlatformFileAccess, PlatformFileStatus } from '../../generated/prisma/client';
import { PlatformFilesService } from './platform-files.service';
import { PrismaService } from '../prisma/prisma.service';
import { CmsMediaStorageService } from '../cms-media/cms-media-storage.service';

describe('PlatformFilesService', () => {
  let prisma: any;
  let storage: any;
  let service: PlatformFilesService;

  beforeEach(() => {
    prisma = {
      platformFileAsset: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
        create: jest.fn().mockResolvedValue({ id: 'file-1', status: PlatformFileStatus.PENDING_UPLOAD }),
        update: jest.fn().mockResolvedValue({ id: 'file-1', status: PlatformFileStatus.READY }),
      },
      auditLog: { create: jest.fn().mockResolvedValue({ id: 'audit-1' }) },
    };
    storage = {
      ensurePrivateFilesCors: jest.fn().mockResolvedValue(undefined),
      uploadUrl: jest.fn().mockReturnValue('https://storage.example/upload'),
      privateFilesBucketName: jest.fn().mockReturnValue('kuhrsa-media-staging'),
      verifyUpload: jest.fn().mockResolvedValue(undefined),
      read: jest.fn().mockResolvedValue(Buffer.from('%PDF-1.7\nbody\n%%EOF')),
      sign: jest.fn().mockReturnValue('https://storage.example/private-download'),
      delete: jest.fn().mockResolvedValue(undefined),
    };
    service = new PlatformFilesService(prisma as PrismaService, storage as CmsMediaStorageService);
  });

  it('rejects executable and unsupported file formats', async () => {
    await expect(service.createUploadIntent('org-1', 'user-1', {
      fileName: 'payload.exe', contentType: 'application/octet-stream', sizeBytes: 40,
    })).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.platformFileAsset.create).not.toHaveBeenCalled();
  });

  it('creates a restricted upload by default', async () => {
    const result = await service.createUploadIntent('org-1', 'user-1', {
      fileName: 'minutes.pdf', contentType: 'application/pdf', sizeBytes: 22,
    });
    expect(result.uploadUrl).toBe('https://storage.example/upload');
    expect(prisma.platformFileAsset.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        organizationId: 'org-1', uploadedByUserId: 'user-1',
        access: PlatformFileAccess.RESTRICTED,
        status: PlatformFileStatus.PENDING_UPLOAD,
      }),
    }));
  });

  it('requires ownership or management permission for restricted downloads', async () => {
    prisma.platformFileAsset.findFirst.mockResolvedValue({
      id: 'file-1', uploadedByUserId: 'other-user', objectKey: 'private/file.pdf',
      fileName: 'minutes.pdf', contentType: 'application/pdf', sizeBytes: 22,
      access: PlatformFileAccess.RESTRICTED, status: PlatformFileStatus.READY,
    });
    await expect(service.download('org-1', 'user-1', 'file-1', false, false))
      .rejects.toBeInstanceOf(ForbiddenException);
    expect(storage.sign).not.toHaveBeenCalled();
  });
});
