import { Body, Controller, Delete, Get, Param, Post, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions/permissions.guard';
import { Permissions } from '../auth/decorators/permissions/permissions.decorator';
import { AuthenticatedRequest } from '../auth/types/authenticated-request';
import { AttachmentsService } from './attachments.service';
import { CreateAttachmentIntentDto } from './dto/create-attachment-intent.dto';

@Controller('attachments')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AttachmentsController {
  constructor(private readonly attachments: AttachmentsService) {}

  @Post('upload-intent')
  @Permissions('communication.notifications.manage')
  createUploadIntent(@Body() dto: CreateAttachmentIntentDto, @Request() req: AuthenticatedRequest) {
    return this.attachments.createUploadIntent(req.user.organizationId, req.user.id, dto);
  }

  @Get('campaign/:campaignId')
  @Permissions('communication.notifications.view')
  listCampaign(@Param('campaignId') campaignId: string, @Request() req: AuthenticatedRequest) {
    return this.attachments.listCampaign(campaignId, req.user.organizationId);
  }

  @Post(':id/complete')
  @Permissions('communication.notifications.manage')
  completeUpload(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.attachments.completeUpload(id, req.user.organizationId, req.user.id);
  }

  @Get(':id/download')
  @Permissions('communication.notifications.view')
  createDownloadUrl(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.attachments.createDownloadUrl(id, req.user.organizationId);
  }

  @Delete(':id')
  @Permissions('communication.notifications.manage')
  delete(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.attachments.delete(id, req.user.organizationId, req.user.id);
  }
}
