import { Controller, Get, Param, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AuthenticatedRequest } from '../auth/types/authenticated-request';
import { AttachmentsService } from './attachments.service';

@Controller('attachments/member')
@UseGuards(JwtAuthGuard)
export class MemberAttachmentsController {
  constructor(private readonly attachments: AttachmentsService) {}

  @Get(':id/download')
  createDownloadUrl(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.attachments.createMemberDownloadUrl(id, req.user.organizationId, req.user.id);
  }
}
