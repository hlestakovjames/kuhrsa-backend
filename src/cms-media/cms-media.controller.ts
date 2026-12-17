import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { PermissionsGuard } from '../auth/guards/permissions/permissions.guard';
import { Permissions } from '../auth/decorators/permissions/permissions.decorator';
import { AuthenticatedRequest } from '../auth/types/authenticated-request';
import { CmsMediaService, CreateCmsMediaDto, ListCmsMediaQuery, UpdateCmsMediaDto } from './cms-media.service';
import { CmsMediaGovernanceService } from './cms-media-governance.service';

@Controller('cms/media')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class CmsMediaController {
  constructor(private readonly media: CmsMediaService, private readonly governance: CmsMediaGovernanceService) {}

  @Get()
  @Permissions('content.media.view')
  list(@Request() req: AuthenticatedRequest, @Query() query: ListCmsMediaQuery) {
    return this.media.list(req.user.organizationId, query);
  }

  @Get(':id/usage')
  @Permissions('content.media.view')
  usage(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.governance.getUsage(req.user.organizationId, id);
  }

  @Post('upload-intent')
  @Permissions('content.media.manage')
  createUploadIntent(@Body() dto: CreateCmsMediaDto, @Request() req: AuthenticatedRequest) {
    return this.media.createUploadIntent(req.user.organizationId, req.user.id, dto);
  }

  @Post(':id/complete')
  @Permissions('content.media.manage')
  completeUpload(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.media.completeUpload(req.user.organizationId, req.user.id, id);
  }

  @Patch(':id')
  @Permissions('content.media.manage')
  update(@Param('id') id: string, @Body() dto: UpdateCmsMediaDto, @Request() req: AuthenticatedRequest) {
    return this.media.update(req.user.organizationId, id, dto);
  }

  @Post(':id/publish')
  @Permissions('content.media.manage')
  publish(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.media.publish(req.user.organizationId, req.user.id, id);
  }

  @Delete(':id')
  @Permissions('content.media.manage')
  async archive(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    await this.governance.assertCanArchive(req.user.organizationId, id);
    return this.media.archive(req.user.organizationId, req.user.id, id);
  }
}
