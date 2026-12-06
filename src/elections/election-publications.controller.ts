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
import {
  ElectionPublicationDto,
  PublishElectionPublicationDto,
  WithdrawElectionPublicationDto,
} from './dto/election-publication.dto';
import { ElectionPublicationsService } from './election-publications.service';

@Controller('elections')
@UseGuards(AuthGuard('jwt'))
export class ElectionPublicationsController {
  constructor(private readonly publications: ElectionPublicationsService) {}

  @Get('cycles/:cycleId/publication')
  @UseGuards(PermissionsGuard)
  @Permissions('elections.publications.view')
  getForCycle(@Param('cycleId') cycleId: string, @Request() req: AuthenticatedRequest) {
    return this.publications.listForCycle(req.user.organizationId, cycleId);
  }

  @Post('cycles/:cycleId/publication')
  @UseGuards(PermissionsGuard)
  @Permissions('elections.publications.create')
  createDraft(
    @Param('cycleId') cycleId: string,
    @Body() body: ElectionPublicationDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.publications.createDraft(req.user.organizationId, req.user.id, cycleId, body);
  }

  @Patch('publications/:publicationId')
  @UseGuards(PermissionsGuard)
  @Permissions('elections.publications.update')
  updateDraft(
    @Param('publicationId') publicationId: string,
    @Body() body: ElectionPublicationDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.publications.updateDraft(req.user.organizationId, req.user.id, publicationId, body);
  }

  @Post('publications/:publicationId/publish')
  @UseGuards(PermissionsGuard)
  @Permissions('elections.publications.publish')
  publish(
    @Param('publicationId') publicationId: string,
    @Body() body: PublishElectionPublicationDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.publications.publish(req.user.organizationId, req.user.id, publicationId, body);
  }

  @Post('publications/:publicationId/withdraw')
  @UseGuards(PermissionsGuard)
  @Permissions('elections.publications.withdraw')
  withdraw(
    @Param('publicationId') publicationId: string,
    @Body() body: WithdrawElectionPublicationDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.publications.withdraw(req.user.organizationId, req.user.id, publicationId, body.reason);
  }

  @Get('member/publications')
  listForMembers(@Request() req: AuthenticatedRequest) {
    return this.publications.listMemberPublications(req.user.organizationId);
  }
}
