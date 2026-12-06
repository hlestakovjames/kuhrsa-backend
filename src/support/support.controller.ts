import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { SupportCaseStatus } from '../../generated/prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions/permissions.guard';
import { Permissions } from '../auth/decorators/permissions/permissions.decorator';
import { AuthenticatedRequest } from '../auth/types/authenticated-request';
import { CreateSupportCaseDto } from './dto/create-support-case.dto';
import { CreateSupportMessageDto } from './dto/create-support-message.dto';
import { UpdateSupportCaseDto } from './dto/update-support-case.dto';
import { SupportService } from './support.service';

@Controller('support')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class SupportController {
  constructor(private readonly support: SupportService) {}

  @Get('me/cases')
  listMine(@Request() req: AuthenticatedRequest) {
    return this.support.listMine(req.user.id, req.user.organizationId, req.user.member?.id);
  }

  @Post('me/cases')
  createMine(@Body() dto: CreateSupportCaseDto, @Request() req: AuthenticatedRequest) {
    return this.support.createMine(req.user.id, req.user.organizationId, req.user.member?.id, dto);
  }

  @Get('me/cases/:id')
  findMine(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.support.findMine(id, req.user.id, req.user.organizationId, req.user.member?.id);
  }

  @Post('me/cases/:id/messages')
  replyMine(@Param('id') id: string, @Body() dto: CreateSupportMessageDto, @Request() req: AuthenticatedRequest) {
    return this.support.replyMine(id, req.user.id, req.user.organizationId, req.user.member?.id, dto);
  }

  @Get('cases')
  @Permissions('communication.member_communications.view')
  listOrganization(@Request() req: AuthenticatedRequest, @Query('status') status?: SupportCaseStatus) {
    return this.support.listOrganization(req.user.organizationId, status);
  }

  @Get('cases/:id')
  @Permissions('communication.member_communications.view')
  findOrganization(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.support.findOrganization(id, req.user.organizationId);
  }

  @Post('cases/:id/messages')
  @Permissions('communication.member_communications.manage')
  replyOrganization(@Param('id') id: string, @Body() dto: CreateSupportMessageDto, @Request() req: AuthenticatedRequest) {
    return this.support.replyOrganization(id, req.user.id, req.user.organizationId, dto);
  }

  @Post('cases/:id/assign-me')
  @Permissions('communication.member_communications.manage')
  assignToMe(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.support.assignOrganizationToSelf(id, req.user.id, req.user.organizationId);
  }

  @Post('cases/:id/unassign')
  @Permissions('communication.member_communications.manage')
  unassign(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.support.unassignOrganization(id, req.user.id, req.user.organizationId);
  }

  @Patch('cases/:id')
  @Permissions('communication.member_communications.manage')
  updateOrganization(@Param('id') id: string, @Body() dto: UpdateSupportCaseDto, @Request() req: AuthenticatedRequest) {
    return this.support.updateOrganization(id, req.user.id, req.user.organizationId, dto);
  }
}
