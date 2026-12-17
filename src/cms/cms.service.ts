import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CmsPageStatus, Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCmsPageDto } from './dto/create-cms-page.dto';
import { UpdateCmsPageDto } from './dto/update-cms-page.dto';

@Injectable()
export class CmsService {
  constructor(private readonly prisma: PrismaService) {}

  listPages(organizationId: string) {
    return this.prisma.cmsPage.findMany({
      where: { organizationId },
      select: {
        id: true,
        slug: true,
        title: true,
        introduction: true,
        seoTitle: true,
        seoDescription: true,
        status: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: [{ updatedAt: 'desc' }, { title: 'asc' }],
    });
  }

  async getPage(organizationId: string, pageId: string) {
    const page = await this.prisma.cmsPage.findFirst({
      where: { id: pageId, organizationId },
      include: { revisions: { orderBy: { revisionNumber: 'desc' } } },
    });
    if (!page) throw new NotFoundException('CMS page not found.');
    return page;
  }

  async createPage(
    organizationId: string,
    actorUserId: string,
    dto: CreateCmsPageDto,
  ) {
    const sections = this.validateSections(dto.sections);
    const slug = this.normalizeSlug(dto.slug);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const page = await tx.cmsPage.create({
          data: {
            organizationId,
            slug,
            title: dto.title.trim(),
            introduction: dto.introduction?.trim() || null,
            sections,
            seoTitle: dto.seoTitle?.trim() || null,
            seoDescription: dto.seoDescription?.trim() || null,
            createdByUserId: actorUserId,
            updatedByUserId: actorUserId,
          },
        });
        await tx.cmsPageRevision.create({
          data: {
            pageId: page.id,
            revisionNumber: 1,
            title: page.title,
            slug: page.slug,
            introduction: page.introduction,
            sections: this.toInputJson(page.sections),
            seoTitle: page.seoTitle,
            seoDescription: page.seoDescription,
            createdByUserId: actorUserId,
            changeNote: dto.changeNote?.trim() || 'Initial draft',
          },
        });
        await tx.auditLog.create({
          data: {
            organizationId,
            actorUserId,
            action: 'CREATE',
            entityType: 'CmsPage',
            entityId: page.id,
            newValue: {
              slug: page.slug,
              title: page.title,
              status: page.status,
            },
          },
        });
        return page;
      });
    } catch (error) {
      this.rethrowUniqueConflict(error);
    }
  }

  async updatePage(
    organizationId: string,
    actorUserId: string,
    pageId: string,
    dto: UpdateCmsPageDto,
  ) {
    const hasContentChanges =
      dto.slug !== undefined ||
      dto.title !== undefined ||
      dto.introduction !== undefined ||
      dto.sections !== undefined ||
      dto.seoTitle !== undefined ||
      dto.seoDescription !== undefined;
    if (!hasContentChanges) {
      throw new BadRequestException('At least one page field must be supplied.');
    }
    const sections =
      dto.sections === undefined ? undefined : this.validateSections(dto.sections);
    const slug = dto.slug === undefined ? undefined : this.normalizeSlug(dto.slug);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const existing = await tx.cmsPage.findFirst({
          where: { id: pageId, organizationId },
        });
        if (!existing) throw new NotFoundException('CMS page not found.');
        if (existing.status === CmsPageStatus.ARCHIVED) {
          throw new ConflictException('Archived pages cannot be edited.');
        }

        const updated = await tx.cmsPage.update({
          where: { id: pageId },
          data: {
            ...(slug !== undefined ? { slug } : {}),
            ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
            ...(dto.introduction !== undefined
              ? { introduction: dto.introduction.trim() || null }
              : {}),
            ...(sections !== undefined ? { sections } : {}),
            ...(dto.seoTitle !== undefined
              ? { seoTitle: dto.seoTitle.trim() || null }
              : {}),
            ...(dto.seoDescription !== undefined
              ? { seoDescription: dto.seoDescription.trim() || null }
              : {}),
            updatedByUserId: actorUserId,
          },
        });
        const revision = await tx.cmsPageRevision.aggregate({
          where: { pageId },
          _max: { revisionNumber: true },
        });
        await tx.cmsPageRevision.create({
          data: {
            pageId,
            revisionNumber: (revision._max.revisionNumber ?? 0) + 1,
            title: updated.title,
            slug: updated.slug,
            introduction: updated.introduction,
            sections: this.toInputJson(updated.sections),
            seoTitle: updated.seoTitle,
            seoDescription: updated.seoDescription,
            createdByUserId: actorUserId,
            changeNote: dto.changeNote?.trim() || null,
          },
        });
        await tx.auditLog.create({
          data: {
            organizationId,
            actorUserId,
            action: 'UPDATE',
            entityType: 'CmsPage',
            entityId: pageId,
            oldValue: {
              slug: existing.slug,
              title: existing.title,
              status: existing.status,
            },
            newValue: {
              slug: updated.slug,
              title: updated.title,
              status: updated.status,
            },
          },
        });
        return updated;
      });
    } catch (error) {
      this.rethrowUniqueConflict(error);
    }
  }

  async archivePage(organizationId: string, actorUserId: string, pageId: string) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.cmsPage.findFirst({
        where: { id: pageId, organizationId },
      });
      if (!existing) throw new NotFoundException('CMS page not found.');
      if (existing.status === CmsPageStatus.ARCHIVED) return existing;

      const updated = await tx.cmsPage.update({
        where: { id: pageId },
        data: { status: CmsPageStatus.ARCHIVED, updatedByUserId: actorUserId },
      });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'UPDATE',
          entityType: 'CmsPage',
          entityId: pageId,
          oldValue: { status: existing.status },
          newValue: { status: updated.status },
        },
      });
      return updated;
    });
  }

  private normalizeSlug(value: string) {
    const slug = value.trim().toLowerCase();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      throw new BadRequestException('Page slug must use lowercase letters, numbers and hyphens.');
    }
    return slug;
  }

  private validateSections(value: unknown): Prisma.InputJsonValue {
    if (!Array.isArray(value) || value.length > 100) {
      throw new BadRequestException('Page sections must be an array containing at most 100 entries.');
    }
    if (value.some((section) => !section || typeof section !== 'object' || Array.isArray(section))) {
      throw new BadRequestException('Each page section must be a JSON object.');
    }
    const serialized = JSON.stringify(value);
    if (serialized.length > 1_000_000) {
      throw new BadRequestException('Page section content exceeds the 1 MB limit.');
    }
    return JSON.parse(serialized) as Prisma.InputJsonValue;
  }

  private toInputJson(value: Prisma.JsonValue): Prisma.InputJsonValue {
    return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
  }

  private rethrowUniqueConflict(error: unknown): never {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === 'P2002'
    ) {
      throw new ConflictException('A page with this slug already exists.');
    }
    throw error;
  }
}
