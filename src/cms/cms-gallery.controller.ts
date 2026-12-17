import { Body, Controller, Get, Param, Patch, Post, Request, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Permissions } from '../auth/decorators/permissions/permissions.decorator';
import { PermissionsGuard } from '../auth/guards/permissions/permissions.guard';
import { AuthenticatedRequest } from '../auth/types/authenticated-request';
import { CmsGalleryService } from './cms-gallery.service';
import { CreateCmsGalleryDto } from './dto/create-cms-gallery.dto';
import { UpdateCmsGalleryDto } from './dto/update-cms-gallery.dto';

@Controller('cms/galleries')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class CmsGalleryController {
  constructor(private readonly galleries: CmsGalleryService) {}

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

  @Patch(':id')
  @Permissions('content.gallery.manage')
  update(@Param('id') id: string, @Body() dto: UpdateCmsGalleryDto, @Request() req: AuthenticatedRequest) {
    return this.galleries.update(req.user.organizationId, req.user.id, id, dto);
  }
}
