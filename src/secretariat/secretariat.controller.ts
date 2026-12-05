import { Body, Controller, Get, Param, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Permissions } from '../auth/decorators/permissions/permissions.decorator';
import { PermissionsGuard } from '../auth/guards/permissions/permissions.guard';
import { AuthenticatedRequest } from '../auth/types/authenticated-request';
import { CreateCorrespondenceDto } from './dto/create-correspondence.dto';
import { UpdateCorrespondenceStatusDto } from './dto/update-correspondence-status.dto';
import { SecretariatService } from './secretariat.service';
import { CreateLetterDraftDto } from './dto/create-letter-draft.dto';
import { CreateNoticeDraftDto } from './dto/create-notice-draft.dto';
import { UpdateDraftStatusDto } from './dto/update-draft-status.dto';
import { UpdateLetterDraftDto } from './dto/update-letter-draft.dto';
import { UpdateNoticeDraftDto } from './dto/update-notice-draft.dto';
import { CreateSecretariatDocumentDto } from './dto/create-secretariat-document.dto';

@Controller('secretariat')
@UseGuards(AuthGuard('jwt'))
export class SecretariatController {
  constructor(private readonly service: SecretariatService) {}

  @Get('correspondence')
  @UseGuards(PermissionsGuard)
  @Permissions('secretariat.correspondence.view')
  listCorrespondence(@Request() req: AuthenticatedRequest, @Query('direction') direction?: string) {
    return this.service.listCorrespondence(req.user.organizationId, direction);
  }

  @Post('correspondence')
  @UseGuards(PermissionsGuard)
  @Permissions('secretariat.correspondence.manage')
  createCorrespondence(@Body() dto: CreateCorrespondenceDto, @Request() req: AuthenticatedRequest) {
    return this.service.createCorrespondence(req.user.organizationId, req.user.id, dto);
  }

  @Post('correspondence/:id/status')
  @UseGuards(PermissionsGuard)
  @Permissions('secretariat.correspondence.manage')
  updateCorrespondenceStatus(@Param('id') id: string, @Body() dto: UpdateCorrespondenceStatusDto, @Request() req: AuthenticatedRequest) {
    return this.service.updateCorrespondenceStatus(id, req.user.organizationId, req.user.id, dto);
  }

  @Get('letter-drafts')
  @UseGuards(PermissionsGuard)
  @Permissions('secretariat.letters.view')
  listLetterDrafts(@Request() req: AuthenticatedRequest) {
    return this.service.listLetterDrafts(req.user.organizationId);
  }

  @Post('letter-drafts')
  @UseGuards(PermissionsGuard)
  @Permissions('secretariat.letters.create')
  createLetterDraft(@Body() dto: CreateLetterDraftDto, @Request() req: AuthenticatedRequest) {
    return this.service.createLetterDraft(req.user.organizationId, req.user.id, dto);
  }

  @Post('letter-drafts/:id/status')
  @UseGuards(PermissionsGuard)
  @Permissions('secretariat.letters.update')
  updateLetterDraftStatus(@Param('id') id: string, @Body() dto: UpdateDraftStatusDto, @Request() req: AuthenticatedRequest) {
    return this.service.updateLetterDraftStatus(id, req.user.organizationId, req.user.id, dto);
  }

  @Get('notice-drafts')
  @UseGuards(PermissionsGuard)
  @Permissions('secretariat.notices.view')
  listNoticeDrafts(@Request() req: AuthenticatedRequest) {
    return this.service.listNoticeDrafts(req.user.organizationId);
  }

  @Post('notice-drafts')
  @UseGuards(PermissionsGuard)
  @Permissions('secretariat.notices.manage')
  createNoticeDraft(@Body() dto: CreateNoticeDraftDto, @Request() req: AuthenticatedRequest) {
    return this.service.createNoticeDraft(req.user.organizationId, req.user.id, dto);
  }

  @Post('notice-drafts/:id/status')
  @UseGuards(PermissionsGuard)
  @Permissions('secretariat.notices.manage')
  updateNoticeDraftStatus(@Param('id') id: string, @Body() dto: UpdateDraftStatusDto, @Request() req: AuthenticatedRequest) {
    return this.service.updateNoticeDraftStatus(id, req.user.organizationId, req.user.id, dto);
  }


  @Patch('letter-drafts/:id')
  @UseGuards(PermissionsGuard)
  @Permissions('secretariat.letters.update')
  editLetterDraft(@Param('id') id: string, @Body() dto: UpdateLetterDraftDto, @Request() req: AuthenticatedRequest) {
    return this.service.editLetterDraft(id, req.user.organizationId, req.user.id, dto);
  }

  @Patch('notice-drafts/:id')
  @UseGuards(PermissionsGuard)
  @Permissions('secretariat.notices.manage')
  editNoticeDraft(@Param('id') id: string, @Body() dto: UpdateNoticeDraftDto, @Request() req: AuthenticatedRequest) {
    return this.service.editNoticeDraft(id, req.user.organizationId, req.user.id, dto);
  }


  @Get('documents')
  @UseGuards(PermissionsGuard)
  @Permissions('secretariat.documents.view')
  listDocuments(@Request() req: AuthenticatedRequest) {
    return this.service.listDocuments(req.user.organizationId);
  }

  @Post('documents')
  @UseGuards(PermissionsGuard)
  @Permissions('secretariat.documents.manage')
  createDocument(@Body() dto: CreateSecretariatDocumentDto, @Request() req: AuthenticatedRequest) {
    return this.service.createDocument(req.user.organizationId, req.user.id, dto);
  }

  @Get('reports')
  @UseGuards(PermissionsGuard)
  @Permissions('secretariat.reports.view')
  getReports(@Request() req: AuthenticatedRequest) {
    return this.service.getReports(req.user.organizationId);
  }

}