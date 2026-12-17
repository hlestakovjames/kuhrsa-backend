import { Body, Controller, Get, Header, Param, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Permissions } from '../auth/decorators/permissions/permissions.decorator';
import { PermissionsGuard } from '../auth/guards/permissions/permissions.guard';
import { AuthenticatedRequest } from '../auth/types/authenticated-request';
import { CmsGalleryService } from './cms-gallery.service';
import { CmsPreviewService } from './cms-preview.service';
import { CmsPreviewContentType } from '../../generated/prisma/client';
import { CmsGalleryReviewDto } from './dto/cms-gallery-review.dto';
import { CreateCmsGalleryDto } from './dto/create-cms-gallery.dto';
import { UpdateCmsGalleryDto } from './dto/update-cms-gallery.dto';

@Controller('cms/galleries')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class CmsGalleryController {
  constructor(private readonly galleries: CmsGalleryService, private readonly previews: CmsPreviewService) {}

  @Get()
  @Permissions('content.gallery.view')
  list(@Request() req: AuthenticatedRequest) {
    return this.galleries.list(req.user.organizationId);
  }

  @Get(':id')
  @Permissions('content.gallery.view')
  get(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.galleries.get(req.user.organizationId, id);
  }

  @Post()
  @Permissions('content.gallery.manage')
  create(@Body() dto: CreateCmsGalleryDto, @Request() req: AuthenticatedRequest) {
    return this.galleries.create(req.user.organizationId, req.user.id, dto);
  }

  @Post(':id/preview-grants')
  @Permissions('content.gallery.view')
  createPreviewGrant(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.previews.createGrant(req.user.organizationId, req.user.id, CmsPreviewContentType.GALLERY, id);
  }

  @Post(':id/submit-review')
  @Permissions('content.gallery.manage')
  submitForReview(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.galleries.submitForReview(req.user.organizationId, req.user.id, id);
  }

  @Post(':id/review')
  @Permissions('content.publishing.review')
  review(@Param('id') id: string, @Body() body: CmsGalleryReviewDto, @Request() req: AuthenticatedRequest) {
    return this.galleries.review(req.user.organizationId, req.user.id, id, body.decision, body.notes);
  }

  @Post(':id/publish')
  @Permissions('content.publishing.publish')
  publish(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.galleries.publish(req.user.organizationId, req.user.id, id);
  }

  @Post(':id/archive')
  @Permissions('content.gallery.manage')
  archive(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.galleries.archive(req.user.organizationId, req.user.id, id);
  }

  @Patch(':id')
  @Permissions('content.gallery.manage')
  update(@Param('id') id: string, @Body() dto: UpdateCmsGalleryDto, @Request() req: AuthenticatedRequest) {
    return this.galleries.update(req.user.organizationId, req.user.id, id, dto);
  }
}


@Controller('cms/public/galleries')
export class CmsGalleryPublicController {
  constructor(private readonly galleries: CmsGalleryService) {}

  @Get()
  @Header('Cache-Control', 'public, max-age=60, s-maxage=60, stale-while-revalidate=30')
  @Header('X-Robots-Tag', 'index, follow')
  list(@Query('organizationCode') organizationCode: string, @Query('category') category?: string) {
    return this.galleries.publicList(organizationCode, category);
  }

  @Get(':slug')
  @Header('Cache-Control', 'public, max-age=60, s-maxage=60, stale-while-revalidate=30')
  @Header('X-Robots-Tag', 'index, follow')
  get(@Param('slug') slug: string, @Query('organizationCode') organizationCode: string) {
    return this.galleries.publicGet(organizationCode, slug);
  }
}
