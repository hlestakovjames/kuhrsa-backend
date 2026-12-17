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

@Controller('cms/pages')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class CmsController {
  constructor(private readonly cms: CmsService) {}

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

  @Post(':id/archive')
  @Permissions('content.pages.manage')
  archive(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.cms.archivePage(req.user.organizationId, req.user.id, id);
  }
}
