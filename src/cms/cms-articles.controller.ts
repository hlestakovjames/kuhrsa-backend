import { Body, Controller, Get, Header, Param, ParseEnumPipe, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { CmsTaxonomyType } from '../../generated/prisma/client';
import { Permissions } from '../auth/decorators/permissions/permissions.decorator';
import { PermissionsGuard } from '../auth/guards/permissions/permissions.guard';
import { AuthenticatedRequest } from '../auth/types/authenticated-request';
import { CmsArticlesService } from './cms-articles.service';
import { CreateCmsArticleDto } from './dto/create-cms-article.dto';
import { UpdateCmsArticleDto } from './dto/update-cms-article.dto';
import { CreateCmsTaxonomyDto } from './dto/create-cms-taxonomy.dto';
import { UpdateCmsTaxonomyDto } from './dto/update-cms-taxonomy.dto';
import { CmsArticleReviewDto } from './dto/cms-article-review.dto';
import { CmsPreviewService } from './cms-preview.service';
import { CmsPreviewContentType } from '../../generated/prisma/client';

@Controller('cms/articles')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class CmsArticlesController {
  constructor(private readonly articles: CmsArticlesService, private readonly previews: CmsPreviewService) {}

  @Get() @Permissions('content.articles.view')
  list(@Request() req: AuthenticatedRequest) { return this.articles.list(req.user.organizationId); }

  @Get('taxonomies') @Permissions('content.articles.view')
  taxonomies(@Request() req: AuthenticatedRequest, @Query('type', new ParseEnumPipe(CmsTaxonomyType, { optional: true })) type?: CmsTaxonomyType) { return this.articles.listTaxonomies(req.user.organizationId, type); }

  @Post('taxonomies') @Permissions('content.articles.manage')
  createTaxonomy(@Body() dto: CreateCmsTaxonomyDto, @Request() req: AuthenticatedRequest) { return this.articles.createTaxonomy(req.user.organizationId, dto); }

  @Patch('taxonomies/:id') @Permissions('content.articles.manage')
  updateTaxonomy(@Param('id') id: string, @Body() dto: UpdateCmsTaxonomyDto, @Request() req: AuthenticatedRequest) { return this.articles.updateTaxonomy(req.user.organizationId, id, dto); }

  @Post('taxonomies/:id/delete') @Permissions('content.articles.manage')
  deleteTaxonomy(@Param('id') id: string, @Request() req: AuthenticatedRequest) { return this.articles.deleteTaxonomy(req.user.organizationId, id); }

  @Get(':id') @Permissions('content.articles.view')
  get(@Param('id') id: string, @Request() req: AuthenticatedRequest) { return this.articles.get(req.user.organizationId, id); }

  @Post() @Permissions('content.articles.manage')
  create(@Body() dto: CreateCmsArticleDto, @Request() req: AuthenticatedRequest) { return this.articles.create(req.user.organizationId, req.user.id, dto); }

  @Patch(':id') @Permissions('content.articles.manage')
  update(@Param('id') id: string, @Body() dto: UpdateCmsArticleDto, @Request() req: AuthenticatedRequest) { return this.articles.update(req.user.organizationId, req.user.id, id, dto); }

  @Post(':id/preview-grants') @Permissions('content.articles.view')
  createPreviewGrant(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.previews.createGrant(req.user.organizationId, req.user.id, CmsPreviewContentType.ARTICLE, id);
  }

  @Post(':id/submit-review') @Permissions('content.articles.manage')
  submit(@Param('id') id: string, @Request() req: AuthenticatedRequest) { return this.articles.submitForReview(req.user.organizationId, req.user.id, id); }

  @Post(':id/review') @Permissions('content.publishing.review')
  review(@Param('id') id: string, @Body() body: CmsArticleReviewDto, @Request() req: AuthenticatedRequest) { return this.articles.review(req.user.organizationId, req.user.id, id, body.decision, body.notes); }

  @Post(':id/publish') @Permissions('content.publishing.publish')
  publish(@Param('id') id: string, @Request() req: AuthenticatedRequest) { return this.articles.publish(req.user.organizationId, req.user.id, id); }

  @Post(':id/archive') @Permissions('content.articles.manage')
  archive(@Param('id') id: string, @Request() req: AuthenticatedRequest) { return this.articles.archive(req.user.organizationId, req.user.id, id); }
}

@Controller('cms/public/articles')
export class CmsArticlesPublicController {
  constructor(private readonly articles: CmsArticlesService) {}

  @Get() list(@Query('organizationCode') organizationCode: string, @Query('type') type?: CmsTaxonomyType) {
    return this.articles.publicList(organizationCode, type);
  }

  @Get(':slug')
  @Header('Cache-Control', 'public, max-age=60, s-maxage=60, stale-while-revalidate=30')
  @Header('X-Robots-Tag', 'index, follow')
  get(@Param('slug') slug: string, @Query('organizationCode') organizationCode: string) {
    return this.articles.publicGet(organizationCode, slug);
  }
}
