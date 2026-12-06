import { Body, Controller, Get, Param, Patch, Post, Request, UseGuards } from '@nestjs/common';
import { MemberFeedbackStatus } from '../../generated/prisma/client';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermissionsGuard } from '../auth/guards/permissions/permissions.guard';
import { Permissions } from '../auth/decorators/permissions/permissions.decorator';
import { AuthenticatedRequest } from '../auth/types/authenticated-request';
import { CreateFeedbackDto } from './dto/create-feedback.dto';
import { UpdateFeedbackDto } from './dto/update-feedback.dto';
import { FeedbackService } from './feedback.service';

@Controller('feedback')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class FeedbackController {
  constructor(private readonly feedback: FeedbackService) {}

  @Get('me')
  listMine(@Request() req: AuthenticatedRequest) {
    return this.feedback.listMine(req.user.id, req.user.organizationId, req.user.member?.id);
  }

  @Post('me')
  createMine(@Body() dto: CreateFeedbackDto, @Request() req: AuthenticatedRequest) {
    return this.feedback.createMine(req.user.id, req.user.organizationId, req.user.member?.id, dto);
  }

  @Get()
  @Permissions('communication.member_communications.view')
  listOrganization(@Request() req: AuthenticatedRequest) {
    return this.feedback.listOrganization(req.user.organizationId);
  }

  @Get(':id')
  @Permissions('communication.member_communications.view')
  findOrganization(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.feedback.findOrganization(id, req.user.organizationId);
  }

  @Patch(':id')
  @Permissions('communication.member_communications.manage')
  updateOrganization(
    @Param('id') id: string,
    @Body() dto: UpdateFeedbackDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.feedback.updateOrganization(id, req.user.id, req.user.organizationId, dto);
  }
}
