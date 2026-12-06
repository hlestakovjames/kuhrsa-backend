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

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions/permissions.guard';
import { Permissions } from '../auth/decorators/permissions/permissions.decorator';
import { AuthenticatedRequest } from '../auth/types/authenticated-request';
import { CreateConversationDto } from './dto/create-conversation.dto';
import { CreateMessageDto } from './dto/create-message.dto';
import { UpdateConversationStatusDto } from './dto/update-conversation-status.dto';
import { MessagesService } from './messages.service';

@Controller('messages')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class MessagesController {
  constructor(private readonly messages: MessagesService) {}

  @Get('me/conversations')
  listMine(@Request() req: AuthenticatedRequest) {
    return this.messages.listMine(req.user.id, req.user.organizationId, req.user.member?.id);
  }

  @Post('me/conversations')
  createMine(@Body() dto: CreateConversationDto, @Request() req: AuthenticatedRequest) {
    return this.messages.createMine(req.user.id, req.user.organizationId, req.user.member?.id, dto);
  }

  @Get('me/conversations/:id')
  findMine(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.messages.findMine(id, req.user.id, req.user.organizationId, req.user.member?.id);
  }

  @Post('me/conversations/:id/messages')
  replyMine(@Param('id') id: string, @Body() dto: CreateMessageDto, @Request() req: AuthenticatedRequest) {
    return this.messages.replyMine(id, req.user.id, req.user.organizationId, req.user.member?.id, dto);
  }

  @Patch('me/conversations/:id/read')
  markMineRead(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.messages.markMineRead(id, req.user.id, req.user.organizationId, req.user.member?.id);
  }

  @Get('conversations')
  @Permissions('communication.messages.view')
  listOrganization(@Request() req: AuthenticatedRequest) {
    return this.messages.listOrganization(req.user.organizationId);
  }

  @Get('conversations/:id')
  @Permissions('communication.messages.view')
  findOrganization(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.messages.findOrganization(id, req.user.organizationId);
  }

  @Post('conversations/:id/messages')
  @Permissions('communication.messages.manage')
  replyOrganization(@Param('id') id: string, @Body() dto: CreateMessageDto, @Request() req: AuthenticatedRequest) {
    return this.messages.replyOrganization(id, req.user.id, req.user.organizationId, dto);
  }

  @Patch('conversations/:id/read')
  @Permissions('communication.messages.view')
  markOrganizationRead(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.messages.markOrganizationRead(id, req.user.id, req.user.organizationId);
  }

  @Patch('conversations/:id/status')
  @Permissions('communication.messages.manage')
  updateStatus(@Param('id') id: string, @Body() dto: UpdateConversationStatusDto, @Request() req: AuthenticatedRequest) {
    return this.messages.updateStatus(id, req.user.organizationId, dto.status);
  }
}
