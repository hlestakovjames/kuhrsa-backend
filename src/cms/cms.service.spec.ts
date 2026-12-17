import { BadRequestException, NotFoundException } from '@nestjs/common';
import { CmsService } from './cms.service';
import { PrismaService } from '../prisma/prisma.service';

describe('CmsService', () => {
  const page = {
    id: 'page-1',
    organizationId: 'org-1',
    slug: 'about-kuhrsa',
    title: 'About KUHRSA',
    introduction: null,
    sections: [],
    seoTitle: null,
    seoDescription: null,
    status: 'DRAFT',
    createdByUserId: 'user-1',
    updatedByUserId: 'user-1',
  };

  let prisma: any;
  let service: CmsService;

  beforeEach(() => {
    prisma = {
      cmsPage: {
        findMany: jest.fn().mockResolvedValue([page]),
        findFirst: jest.fn().mockResolvedValue(page),
      },
      $transaction: jest.fn(async (callback) =>
        callback({
          cmsPage: { create: jest.fn().mockResolvedValue(page) },
          cmsPageRevision: { create: jest.fn().mockResolvedValue({ id: 'revision-1' }) },
          auditLog: { create: jest.fn().mockResolvedValue({ id: 'audit-1' }) },
        }),
      ),
    };
    service = new CmsService(prisma as PrismaService);
  });

  it('lists pages within the supplied organization only', async () => {
    await service.listPages('org-1');
    expect(prisma.cmsPage.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { organizationId: 'org-1' } }),
    );
  });

  it('does not return a page outside the organization scope', async () => {
    prisma.cmsPage.findFirst.mockResolvedValue(null);
    await expect(service.getPage('org-2', 'page-1')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.cmsPage.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'page-1', organizationId: 'org-2' } }),
    );
  });

  it('creates a draft page and persists its initial revision in a transaction', async () => {
    const result = await service.createPage('org-1', 'user-1', {
      slug: 'about-kuhrsa',
      title: 'About KUHRSA',
      sections: [],
    });
    expect(result).toEqual(page);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
  });
});
