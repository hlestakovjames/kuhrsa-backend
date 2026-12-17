import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Permissions } from '../auth/decorators/permissions/permissions.decorator';
import { PermissionsGuard } from '../auth/guards/permissions/permissions.guard';
import { AuthenticatedRequest } from '../auth/types/authenticated-request';
import { CreateCmsPageDto } from './dto/create-cms-page.dto';
import { UpdateCmsPageDto } from './dto/update-cms-page.dto';
import { CmsService } from './cms.service';
import { CmsPageReviewDto } from './dto/cms-page-review.dto';
import { CmsPreviewService } from './cms-preview.service';
import { CmsPreviewContentType } from '../../generated/prisma/client';

@Controller('cms/pages')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class CmsController {
  constructor(private readonly cms: CmsService, private readonly previews: CmsPreviewService) {}

  @Get()
  @Permissions('content.pages.view')
  list(@Request() req: AuthenticatedRequest) {
    return this.cms.listPages(req.user.organizationId);
  }

  @Get(':id')
  @Permissions('content.pages.view')
  get(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.cms.getPage(req.user.organizationId, id);
  }

  @Post()
  @Permissions('content.pages.manage')
  create(@Body() dto: CreateCmsPageDto, @Request() req: AuthenticatedRequest) {
    return this.cms.createPage(req.user.organizationId, req.user.id, dto);
  }

  @Patch(':id')
  @Permissions('content.pages.manage')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateCmsPageDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.cms.updatePage(req.user.organizationId, req.user.id, id, dto);
  }

  @Post(':id/submit-review')
  @Permissions('content.pages.manage')
  submitForReview(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.cms.submitForReview(req.user.organizationId, req.user.id, id);
  }

  @Post(':id/preview-grants')
  @Permissions('content.pages.view')
  createPreviewGrant(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.previews.createGrant(req.user.organizationId, req.user.id, CmsPreviewContentType.PAGE, id);
  }

  @Post(':id/review')
  @Permissions('content.pages.manage')
  review(@Param('id') id: string, @Body() dto: CmsPageReviewDto, @Request() req: AuthenticatedRequest) {
    return this.cms.reviewPage(req.user.organizationId, req.user.id, id, dto.decision, dto.notes);
  }

  @Post(':id/publish')
  @Permissions('content.pages.manage')
  publish(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.cms.publishPage(req.user.organizationId, req.user.id, id);
  }

  @Post(':id/archive')
  @Permissions('content.pages.manage')
  archive(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.cms.archivePage(req.user.organizationId, req.user.id, id);
  }
}
