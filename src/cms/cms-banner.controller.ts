import { Body, Controller, Get, Header, Param, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Permissions } from '../auth/decorators/permissions/permissions.decorator';
import { PermissionsGuard } from '../auth/guards/permissions/permissions.guard';
import { AuthenticatedRequest } from '../auth/types/authenticated-request';
import { CmsBannerService } from './cms-banner.service';
import { CmsPreviewService } from './cms-preview.service';
import { CmsPreviewContentType, CmsBannerPlacement } from '../../generated/prisma/client';
import { CreateCmsBannerDto } from './dto/create-cms-banner.dto';
import { UpdateCmsBannerDto } from './dto/update-cms-banner.dto';
import { CmsBannerReviewDto } from './dto/cms-banner-review.dto';

@Controller('cms/banners')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class CmsBannerController {
  constructor(private readonly banners: CmsBannerService, private readonly previews: CmsPreviewService) {}

  @Get()
  @Permissions('content.banners.view')
  list(@Request() req: AuthenticatedRequest) {
    return this.banners.list(req.user.organizationId);
  }

  @Get(':id')
  @Permissions('content.banners.view')
  get(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.banners.get(req.user.organizationId, id);
  }

  @Post()
  @Permissions('content.banners.manage')
  create(@Body() dto: CreateCmsBannerDto, @Request() req: AuthenticatedRequest) {
    return this.banners.create(req.user.organizationId, req.user.id, dto);
  }

  @Patch(':id')
  @Permissions('content.banners.manage')
  update(@Param('id') id: string, @Body() dto: UpdateCmsBannerDto, @Request() req: AuthenticatedRequest) {
    return this.banners.update(req.user.organizationId, req.user.id, id, dto);
  }

  @Post(':id/preview-grants')
  @Permissions('content.banners.view')
  preview(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.previews.createGrant(req.user.organizationId, req.user.id, CmsPreviewContentType.BANNER, id);
  }

  @Post(':id/submit-review')
  @Permissions('content.banners.manage')
  submit(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.banners.submitForReview(req.user.organizationId, req.user.id, id);
  }

  @Post(':id/review')
  @Permissions('content.publishing.review')
  review(@Param('id') id: string, @Body() dto: CmsBannerReviewDto, @Request() req: AuthenticatedRequest) {
    return this.banners.review(req.user.organizationId, req.user.id, id, dto.decision, dto.notes);
  }

  @Post(':id/publish')
  @Permissions('content.publishing.publish')
  publish(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.banners.publish(req.user.organizationId, req.user.id, id);
  }

  @Post(':id/archive')
  @Permissions('content.banners.manage')
  archive(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.banners.archive(req.user.organizationId, req.user.id, id);
  }
}

@Controller('cms/public/banners')
export class CmsBannerPublicController {
  constructor(private readonly banners: CmsBannerService) {}

  @Get()
  @Header('Cache-Control', 'public, max-age=30, s-maxage=30, stale-while-revalidate=15')
  @Header('X-Robots-Tag', 'index, follow')
  list(@Query('organizationCode') organizationCode: string, @Query('placement') placement?: CmsBannerPlacement) {
    return this.banners.publicList(organizationCode, placement);
  }
}
