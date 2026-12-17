import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { CmsArticleReviewDecision, CmsArticleStatus, CmsTaxonomyType, Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCmsArticleDto } from './dto/create-cms-article.dto';
import { UpdateCmsArticleDto } from './dto/update-cms-article.dto';
import { CreateCmsTaxonomyDto } from './dto/create-cms-taxonomy.dto';
import { UpdateCmsTaxonomyDto } from './dto/update-cms-taxonomy.dto';

const taxonomyInclude = { taxonomies: { include: { taxonomy: true } } } as const;
type ArticleWithTaxonomies = Prisma.CmsArticleGetPayload<{ include: typeof taxonomyInclude }>;

@Injectable()
export class CmsArticlesService {
  constructor(private readonly prisma: PrismaService) {}

  list(organizationId: string) {
    return this.prisma.cmsArticle.findMany({
      where: { organizationId },
      include: taxonomyInclude,
      orderBy: [{ updatedAt: 'desc' }],
    });
  }

  async get(organizationId: string, id: string) {
    const article = await this.prisma.cmsArticle.findFirst({
      where: { id, organizationId },
      include: { ...taxonomyInclude, revisions: { orderBy: { revisionNumber: 'desc' } }, reviews: { orderBy: { createdAt: 'desc' } } },
    });
    if (!article) throw new NotFoundException('Article not found.');
    return article;
  }

  listTaxonomies(organizationId: string, type?: CmsTaxonomyType) {
    return this.prisma.cmsTaxonomy.findMany({
      where: { organizationId, ...(type ? { type } : {}) },
      orderBy: [{ type: 'asc' }, { name: 'asc' }],
    });
  }

  async createTaxonomy(organizationId: string, dto: CreateCmsTaxonomyDto) {
    try {
      return await this.prisma.cmsTaxonomy.create({
        data: { organizationId, type: dto.type, name: dto.name.trim(), slug: dto.slug, description: dto.description?.trim() || null },
      });
    } catch (error) {
      this.rethrowUnique(error, 'A taxonomy item with this name or slug already exists.');
    }
  }

  async updateTaxonomy(organizationId: string, id: string, dto: UpdateCmsTaxonomyDto) {
    if (!dto.name && !dto.slug && dto.description === undefined) throw new BadRequestException('Provide at least one taxonomy field to update.');
    const current = await this.prisma.cmsTaxonomy.findFirst({ where: { id, organizationId } });
    if (!current) throw new NotFoundException('Taxonomy item not found.');
    try {
      return await this.prisma.cmsTaxonomy.update({
        where: { id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
          ...(dto.slug !== undefined ? { slug: dto.slug } : {}),
          ...(dto.description !== undefined ? { description: dto.description.trim() || null } : {}),
        },
      });
    } catch (error) { this.rethrowUnique(error, 'A taxonomy item with this slug already exists.'); }
  }

  async deleteTaxonomy(organizationId: string, id: string) {
    const current = await this.prisma.cmsTaxonomy.findFirst({ where: { id, organizationId } });
    if (!current) throw new NotFoundException('Taxonomy item not found.');
    const usage = await this.prisma.cmsArticleTaxonomy.count({ where: { taxonomyId: id } });
    if (usage > 0) throw new ConflictException('This taxonomy item is assigned to articles. Remove those assignments before deleting it.');
    await this.prisma.cmsTaxonomy.delete({ where: { id } });
    return { id, deleted: true };
  }

  async create(organizationId: string, actorUserId: string, dto: CreateCmsArticleDto) {
    if (!dto.title.trim() || !dto.authorName.trim()) throw new BadRequestException('Article title and author are required.');
    const slug = this.normalizeSlug(dto.slug);
    const body = this.validateBody(dto.body);
    const taxonomyIds = [...new Set(dto.taxonomyIds ?? [])];
    await this.assertTaxonomies(organizationId, taxonomyIds);
    try {
      return await this.prisma.$transaction(async tx => {
        const article = await tx.cmsArticle.create({
          data: {
            organizationId, slug, title: dto.title.trim(), subtitle: dto.subtitle?.trim() || null,
            excerpt: dto.excerpt?.trim() || null, introduction: dto.introduction?.trim() || null,
            body, coverImageUrl: this.validateImageUrl(dto.coverImageUrl), coverImageAlt: dto.coverImageAlt?.trim() || null,
            authorName: dto.authorName.trim(), readingTime: dto.readingTime?.trim() || null,
            featured: dto.featured ?? false, editorPick: dto.editorPick ?? false,
            seoTitle: dto.seoTitle?.trim() || null, seoDescription: dto.seoDescription?.trim() || null,
            createdByUserId: actorUserId, updatedByUserId: actorUserId,
          },
        });
        if (taxonomyIds.length) await tx.cmsArticleTaxonomy.createMany({ data: taxonomyIds.map(taxonomyId => ({ articleId: article.id, taxonomyId })) });
        const taxonomySnapshot = await tx.cmsArticleTaxonomy.findMany({
          where: { articleId: article.id },
          include: { taxonomy: { select: { type: true, name: true, slug: true } } },
        });
        await tx.cmsArticleRevision.create({
          data: this.revisionData(article, actorUserId, 1, dto.changeNote || 'Initial draft',
            taxonomySnapshot.map(item => item.taxonomy)),
        });
        await tx.auditLog.create({ data: { organizationId, actorUserId, action: 'CREATE', entityType: 'CmsArticle', entityId: article.id, newValue: { slug, title: article.title, status: article.status } } });
        return tx.cmsArticle.findUnique({ where: { id: article.id }, include: taxonomyInclude });
      });
    } catch (error) { this.rethrowUnique(error, 'An article with this slug already exists.'); }
  }

  async update(organizationId: string, actorUserId: string, id: string, dto: UpdateCmsArticleDto) {
    const { taxonomyIds, changeNote, ...fields } = dto;
    if (!Object.keys(fields).length && taxonomyIds === undefined) throw new BadRequestException('Provide at least one article field to update.');
    if (taxonomyIds !== undefined) await this.assertTaxonomies(organizationId, [...new Set(taxonomyIds)]);
    const slug = fields.slug === undefined ? undefined : this.normalizeSlug(fields.slug);
    if ((fields.title !== undefined && !fields.title.trim()) || (fields.authorName !== undefined && !fields.authorName.trim())) throw new BadRequestException('Article title and author cannot be empty.');
    const body = fields.body === undefined ? undefined : this.validateBody(fields.body);
    try {
      return await this.prisma.$transaction(async tx => {
        const current = await tx.cmsArticle.findFirst({ where: { id, organizationId } });
        if (!current) throw new NotFoundException('Article not found.');
        if (current.status === CmsArticleStatus.ARCHIVED) throw new ConflictException('Archived articles cannot be edited.');
        const updated = await tx.cmsArticle.update({
          where: { id },
          data: {
            ...(slug !== undefined ? { slug } : {}),
            ...(fields.title !== undefined ? { title: fields.title.trim() } : {}),
            ...(fields.subtitle !== undefined ? { subtitle: fields.subtitle.trim() || null } : {}),
            ...(fields.excerpt !== undefined ? { excerpt: fields.excerpt.trim() || null } : {}),
            ...(fields.introduction !== undefined ? { introduction: fields.introduction.trim() || null } : {}),
            ...(body !== undefined ? { body } : {}),
            ...(fields.coverImageUrl !== undefined ? { coverImageUrl: this.validateImageUrl(fields.coverImageUrl) } : {}),
            ...(fields.coverImageAlt !== undefined ? { coverImageAlt: fields.coverImageAlt.trim() || null } : {}),
            ...(fields.authorName !== undefined ? { authorName: fields.authorName.trim() } : {}),
            ...(fields.readingTime !== undefined ? { readingTime: fields.readingTime.trim() || null } : {}),
            ...(fields.featured !== undefined ? { featured: fields.featured } : {}),
            ...(fields.editorPick !== undefined ? { editorPick: fields.editorPick } : {}),
            ...(fields.seoTitle !== undefined ? { seoTitle: fields.seoTitle.trim() || null } : {}),
            ...(fields.seoDescription !== undefined ? { seoDescription: fields.seoDescription.trim() || null } : {}),
            status: CmsArticleStatus.DRAFT, approvedRevisionNumber: null, updatedByUserId: actorUserId,
          },
        });
        if (taxonomyIds !== undefined) {
          await tx.cmsArticleTaxonomy.deleteMany({ where: { articleId: id } });
          if (taxonomyIds.length) await tx.cmsArticleTaxonomy.createMany({ data: [...new Set(taxonomyIds)].map(taxonomyId => ({ articleId: id, taxonomyId })) });
        }
        const latest = await tx.cmsArticleRevision.aggregate({ where: { articleId: id }, _max: { revisionNumber: true } });
        const taxonomySnapshot = await tx.cmsArticleTaxonomy.findMany({
          where: { articleId: id },
          include: { taxonomy: { select: { type: true, name: true, slug: true } } },
        });
        await tx.cmsArticleRevision.create({
          data: this.revisionData(updated, actorUserId, (latest._max.revisionNumber ?? 0) + 1,
            changeNote, taxonomySnapshot.map(item => item.taxonomy)),
        });
        await tx.cmsUniversalPreviewGrant.updateMany({ where: { organizationId, contentType: 'ARTICLE', contentId: id, revokedAt: null }, data: { revokedAt: new Date() } });
        await tx.auditLog.create({ data: { organizationId, actorUserId, action: 'UPDATE', entityType: 'CmsArticle', entityId: id, oldValue: { status: current.status, slug: current.slug }, newValue: { status: updated.status, slug: updated.slug } } });
        return tx.cmsArticle.findUnique({ where: { id }, include: taxonomyInclude });
      });
    } catch (error) { this.rethrowUnique(error, 'An article with this slug already exists.'); }
  }

  async submitForReview(organizationId: string, actorUserId: string, id: string) {
    const article = await this.prisma.cmsArticle.findFirst({ where: { id, organizationId } });
    if (!article) throw new NotFoundException('Article not found.');
    if (article.status !== CmsArticleStatus.DRAFT && article.status !== CmsArticleStatus.CHANGES_REQUESTED) throw new ConflictException('Only draft articles or articles with requested changes can be submitted.');
    const latest = await this.prisma.cmsArticleRevision.aggregate({ where: { articleId: id }, _max: { revisionNumber: true } });
    if (!latest._max.revisionNumber) throw new ConflictException('An article revision is required before review.');
    return this.prisma.$transaction(async tx => {
      const updated = await tx.cmsArticle.update({ where: { id }, data: { status: CmsArticleStatus.IN_REVIEW, approvedRevisionNumber: null, updatedByUserId: actorUserId } });
      await tx.cmsUniversalPreviewGrant.updateMany({ where: { organizationId, contentType: 'ARTICLE', contentId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.auditLog.create({ data: { organizationId, actorUserId, action: 'OTHER', entityType: 'CmsArticle', entityId: id, newValue: { status: updated.status } } });
      return updated;
    });
  }

  async review(organizationId: string, reviewerUserId: string, id: string, decision: CmsArticleReviewDecision, notes?: string) {
    return this.prisma.$transaction(async tx => {
      const article = await tx.cmsArticle.findFirst({ where: { id, organizationId } });
      if (!article) throw new NotFoundException('Article not found.');
      if (article.status !== CmsArticleStatus.IN_REVIEW) throw new ConflictException('Only articles under review can receive a decision.');
      const latest = await tx.cmsArticleRevision.aggregate({ where: { articleId: id }, _max: { revisionNumber: true } });
      const revisionNumber = latest._max.revisionNumber;
      if (!revisionNumber) throw new ConflictException('No article revision is available to review.');
      const review = await tx.cmsArticleReview.create({ data: { articleId: id, revisionNumber, decision, notes: notes?.trim() || null, reviewerUserId } });
      const status = decision === CmsArticleReviewDecision.APPROVED ? CmsArticleStatus.APPROVED : CmsArticleStatus.CHANGES_REQUESTED;
      const updated = await tx.cmsArticle.update({ where: { id }, data: { status, approvedRevisionNumber: decision === CmsArticleReviewDecision.APPROVED ? revisionNumber : null, updatedByUserId: reviewerUserId } });
      await tx.cmsUniversalPreviewGrant.updateMany({ where: { organizationId, contentType: 'ARTICLE', contentId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.auditLog.create({ data: { organizationId, actorUserId: reviewerUserId, action: decision === CmsArticleReviewDecision.APPROVED ? 'APPROVE' : 'REJECT', entityType: 'CmsArticle', entityId: id, newValue: { status, revisionNumber, notes: notes?.trim() || null } } });
      return { article: updated, review };
    });
  }

  async publish(organizationId: string, publisherUserId: string, id: string) {
    return this.prisma.$transaction(async tx => {
      const article = await tx.cmsArticle.findFirst({ where: { id, organizationId } });
      if (!article) throw new NotFoundException('Article not found.');
      if (article.status !== CmsArticleStatus.APPROVED || !article.approvedRevisionNumber) throw new ConflictException('Only an approved article revision can be published.');
      const latest = await tx.cmsArticleRevision.aggregate({ where: { articleId: id }, _max: { revisionNumber: true } });
      if (latest._max.revisionNumber !== article.approvedRevisionNumber) throw new ConflictException('The approved revision is no longer the latest revision.');
      const published = await tx.cmsArticle.update({ where: { id }, data: { status: CmsArticleStatus.PUBLISHED, publishedRevisionNumber: article.approvedRevisionNumber, publishedSlug: article.slug, publishedAt: new Date(), publishedByUserId: publisherUserId, updatedByUserId: publisherUserId } });
      await tx.cmsUniversalPreviewGrant.updateMany({ where: { organizationId, contentType: 'ARTICLE', contentId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.auditLog.create({ data: { organizationId, actorUserId: publisherUserId, action: 'OTHER', entityType: 'CmsArticle', entityId: id, newValue: { status: published.status, revisionNumber: published.publishedRevisionNumber, publishedAt: published.publishedAt } } });
      return published;
    });
  }

  async archive(organizationId: string, actorUserId: string, id: string) {
    return this.prisma.$transaction(async tx => {
      const article = await tx.cmsArticle.findFirst({ where: { id, organizationId } });
      if (!article) throw new NotFoundException('Article not found.');
      if (article.status === CmsArticleStatus.ARCHIVED) return article;
      const updated = await tx.cmsArticle.update({ where: { id }, data: { status: CmsArticleStatus.ARCHIVED, updatedByUserId: actorUserId } });
      await tx.cmsUniversalPreviewGrant.updateMany({ where: { organizationId, contentType: 'ARTICLE', contentId: id, revokedAt: null }, data: { revokedAt: new Date() } });
      await tx.auditLog.create({ data: { organizationId, actorUserId, action: 'UPDATE', entityType: 'CmsArticle', entityId: id, oldValue: { status: article.status }, newValue: { status: updated.status } } });
      return updated;
    });
  }

  async publicList(organizationCode: string, type?: CmsTaxonomyType) {
    if (!organizationCode?.trim()) throw new BadRequestException('An organization code is required.');
    const records = await this.prisma.cmsArticle.findMany({
      where: { organization: { code: organizationCode }, status: CmsArticleStatus.PUBLISHED, publishedRevisionNumber: { not: null }, ...(type ? { taxonomies: { some: { taxonomy: { type } } } } : {}) },
      orderBy: [{ featured: 'desc' }, { publishedAt: 'desc' }],
      include: taxonomyInclude,
    });
    return Promise.all(records.map(article => this.publicArticle(article)));
  }

  async publicGet(organizationCode: string, slug: string) {
    if (!organizationCode?.trim()) throw new BadRequestException('An organization code is required.');
    const article = await this.prisma.cmsArticle.findFirst({
      where: { organization: { code: organizationCode }, publishedSlug: slug, status: CmsArticleStatus.PUBLISHED, publishedRevisionNumber: { not: null } },
      include: taxonomyInclude,
    });
    if (!article) throw new NotFoundException('Published article not found.');
    return this.publicArticle(article);
  }

  private async publicArticle(article: ArticleWithTaxonomies) {
    if (!article.publishedRevisionNumber) throw new NotFoundException('Published article revision not found.');
    const revision = await this.prisma.cmsArticleRevision.findFirst({ where: { articleId: article.id, revisionNumber: article.publishedRevisionNumber } });
    if (!revision) throw new NotFoundException('Published article revision not found.');
    return {
      slug: revision.slug, title: revision.title, subtitle: revision.subtitle, excerpt: revision.excerpt,
      introduction: revision.introduction, body: revision.body, authorName: revision.authorName,
      readingTime: revision.readingTime, coverImageUrl: revision.coverImageUrl, coverImageAlt: revision.coverImageAlt,
      featured: revision.featured, editorPick: revision.editorPick, seoTitle: revision.seoTitle,
      seoDescription: revision.seoDescription, publishedAt: article.publishedAt,
      taxonomies: Array.isArray(revision.taxonomies) ? revision.taxonomies : article.taxonomies.map(item => ({ type: item.taxonomy.type, name: item.taxonomy.name, slug: item.taxonomy.slug })),
    };
  }

  private async assertTaxonomies(organizationId: string, ids: string[]) {
    if (!ids.length) return;
    const count = await this.prisma.cmsTaxonomy.count({ where: { organizationId, id: { in: ids } } });
    if (count !== ids.length) throw new BadRequestException('One or more selected categories, topics, series or tags are unavailable.');
  }

  private revisionData(article: Prisma.CmsArticleGetPayload<{}>, actorUserId: string, revisionNumber: number, changeNote: string | undefined, taxonomies: Array<{ type: CmsTaxonomyType; name: string; slug: string }>) {
    return {
      articleId: article.id, revisionNumber, title: article.title, slug: article.slug, subtitle: article.subtitle,
      excerpt: article.excerpt, introduction: article.introduction, body: article.body as Prisma.InputJsonValue,
      coverImageUrl: article.coverImageUrl, coverImageAlt: article.coverImageAlt, authorName: article.authorName,
      readingTime: article.readingTime, featured: article.featured, editorPick: article.editorPick,
      seoTitle: article.seoTitle, seoDescription: article.seoDescription,
      taxonomies: taxonomies as unknown as Prisma.InputJsonValue,
      createdByUserId: actorUserId, changeNote: changeNote?.trim() || null,
    };
  }

  private normalizeSlug(value: string) {
    const slug = value.trim().toLowerCase();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new BadRequestException('Article slug must use lowercase letters, numbers and hyphens.');
    return slug;
  }

  private validateBody(value: unknown): Prisma.InputJsonValue {
    if (!Array.isArray(value) || value.length > 200) throw new BadRequestException('Article body must contain at most 200 content blocks.');
    if (value.some(block => !block || typeof block !== 'object' || Array.isArray(block))) throw new BadRequestException('Each article content block must be an object.');
    for (const block of value as Record<string, unknown>[]) {
      if (block.mediaRef !== undefined && typeof block.mediaRef !== 'string') throw new BadRequestException('Article media references must be strings.');
      if (block.type === 'IMAGE') {
        if (typeof block.mediaRef !== 'string' || !block.mediaRef.trim()) throw new BadRequestException('Image content blocks require a published media asset.');
        this.validateImageUrl(block.mediaRef);
      }
    }
    if (JSON.stringify(value).length > 1_500_000) throw new BadRequestException('Article content exceeds the 1.5 MB limit.');
    return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
  }

  private validateImageUrl(value?: string | null): string | null {
    const candidate = value?.trim();
    if (!candidate) return null;
    if (candidate.startsWith('/') && !candidate.startsWith('//')) return candidate;
    let parsed: URL;
    try { parsed = new URL(candidate); } catch { throw new BadRequestException('Select a published KUHRSA media asset for the cover image.'); }
    const endpoint = process.env.AWS_ENDPOINT_URL_S3?.trim();
    const bucket = process.env.NEON_PUBLIC_MEDIA_BUCKET?.trim();
    if (!endpoint || !bucket || parsed.origin !== new URL(endpoint).origin || !parsed.pathname.startsWith('/' + bucket + '/')) {
      throw new BadRequestException('Only approved public KUHRSA media assets can be used as cover images.');
    }
    return candidate;
  }

  private rethrowUnique(error: unknown, message: string): never {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002') throw new ConflictException(message);
    throw error;
  }
}
