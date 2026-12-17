import { Body, Controller, Delete, Get, Param, Post, Request, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { PermissionsGuard } from '../auth/guards/permissions/permissions.guard';
import { Permissions } from '../auth/decorators/permissions/permissions.decorator';
import { AuthenticatedRequest } from '../auth/types/authenticated-request';
import { CreatePlatformFileDto, PlatformFilesService } from './platform-files.service';

function hasPermission(req: AuthenticatedRequest, code: string) {
  return req.user.isSystemOwner || (req.user.userRoles ?? []).some((userRole) =>
    (userRole.role.rolePermissions ?? []).some((entry) => entry.permission?.code === code),
  );
}

@Controller('files')
@UseGuards(AuthGuard('jwt'), PermissionsGuard)
export class PlatformFilesController {
  constructor(private readonly files: PlatformFilesService) {}

  @Get()
  @Permissions('resources.documents.view')
  list(@Request() req: AuthenticatedRequest) {
    return this.files.list(req.user.organizationId, req.user.id, hasPermission(req, 'resources.documents.manage'));
  }

  @Post('upload-intent')
  @Permissions('resources.documents.manage')
  createUploadIntent(@Body() dto: CreatePlatformFileDto, @Request() req: AuthenticatedRequest) {
    return this.files.createUploadIntent(req.user.organizationId, req.user.id, dto);
  }

  @Post(':id/complete')
  @Permissions('resources.documents.manage')
  completeUpload(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.files.completeUpload(req.user.organizationId, req.user.id, id);
  }

  @Get(':id/download')
  @Permissions('resources.documents.view')
  download(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.files.download(
      req.user.organizationId, req.user.id, id,
      hasPermission(req, 'resources.documents.manage'), req.user.isSystemOwner,
    );
  }

  @Delete(':id')
  @Permissions('resources.documents.manage')
  archive(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.files.archive(req.user.organizationId, req.user.id, id);
  }
}
