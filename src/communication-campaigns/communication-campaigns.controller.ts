import { Body, Controller, Get, Param, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions/permissions.guard';
import { Permissions } from '../auth/decorators/permissions/permissions.decorator';
import { AuthenticatedRequest } from '../auth/types/authenticated-request';
import { CommunicationCampaignsService } from './communication-campaigns.service';
import { CreateCommunicationTemplateDto } from './dto/create-communication-template.dto';
import { UpdateCommunicationTemplateDto } from './dto/update-communication-template.dto';
import { CreateCommunicationCampaignDto } from './dto/create-communication-campaign.dto';
import { UpdateCommunicationCampaignDto } from './dto/update-communication-campaign.dto';
import { ReviewCommunicationCampaignDto } from './dto/review-communication-campaign.dto';

@Controller('communication')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class CommunicationCampaignsController {
  constructor(private readonly service: CommunicationCampaignsService) {}

  @Get('templates')
  @Permissions('communication.notifications.view')
  listTemplates(@Request() req: AuthenticatedRequest) {
    return this.service.listTemplates(req.user.organizationId);
  }

  @Post('templates')
  @Permissions('communication.notifications.manage')
  createTemplate(@Body() dto: CreateCommunicationTemplateDto, @Request() req: AuthenticatedRequest) {
    return this.service.createTemplate(req.user.organizationId, req.user.id, dto);
  }

  @Get('templates/:id')
  @Permissions('communication.notifications.view')
  getTemplate(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.service.getTemplate(id, req.user.organizationId);
  }

  @Patch('templates/:id')
  @Permissions('communication.notifications.manage')
  updateTemplate(@Param('id') id: string, @Body() dto: UpdateCommunicationTemplateDto, @Request() req: AuthenticatedRequest) {
    return this.service.updateTemplate(id, req.user.organizationId, req.user.id, dto);
  }

  @Post('templates/:id/archive')
  @Permissions('communication.notifications.manage')
  archiveTemplate(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.service.archiveTemplate(id, req.user.organizationId, req.user.id);
  }

  @Get('campaigns')
  @Permissions('communication.notifications.view')
  listCampaigns(@Request() req: AuthenticatedRequest) {
    return this.service.listCampaigns(req.user.organizationId);
  }

  @Post('campaigns')
  @Permissions('communication.notifications.manage')
  createCampaign(@Body() dto: CreateCommunicationCampaignDto, @Request() req: AuthenticatedRequest) {
    return this.service.createCampaign(req.user.organizationId, req.user.id, dto);
  }

  @Get('campaigns/:id')
  @Permissions('communication.notifications.view')
  getCampaign(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.service.getCampaign(id, req.user.organizationId);
  }

  @Get('campaigns/:id/preview')
  @Permissions('communication.notifications.view')
  previewCampaign(
    @Param('id') id: string,
    @Query('page') page: string | undefined,
    @Query('limit') limit: string | undefined,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.service.previewCampaign(id, req.user.organizationId, Number(page ?? 1), Number(limit ?? 25));
  }

  @Patch('campaigns/:id')
  @Permissions('communication.notifications.manage')
  updateCampaign(@Param('id') id: string, @Body() dto: UpdateCommunicationCampaignDto, @Request() req: AuthenticatedRequest) {
    return this.service.updateCampaign(id, req.user.organizationId, req.user.id, dto);
  }

  @Post('campaigns/:id/submit')
  @Permissions('communication.notifications.manage')
  submitCampaign(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.service.submitCampaign(id, req.user.organizationId, req.user.id);
  }

  @Post('campaigns/:id/approve')
  @Permissions('communication.notifications.manage')
  approveCampaign(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.service.approveCampaign(id, req.user.organizationId, req.user.id);
  }

  @Post('campaigns/:id/reject')
  @Permissions('communication.notifications.manage')
  rejectCampaign(@Param('id') id: string, @Body() dto: ReviewCommunicationCampaignDto, @Request() req: AuthenticatedRequest) {
    return this.service.rejectCampaign(id, req.user.organizationId, req.user.id, dto.note);
  }
}
