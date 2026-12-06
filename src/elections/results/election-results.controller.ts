import { Body, Controller, Get, Param, Post, Request, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Permissions } from '../../auth/decorators/permissions/permissions.decorator';
import { PermissionsGuard } from '../../auth/guards/permissions/permissions.guard';
import { AuthenticatedRequest } from '../../auth/types/authenticated-request';
import { IecCommissionerGuard } from '../iec/iec-commissioner.guard';
import {
  ConfigureBallotMethodDto,
  DeclarePetitionConflictDto,
  DetermineElectionPetitionDto,
  FileElectionPetitionDto,
  FinalizeElectionResultsDto,
  RecordElectionTallyDto,
} from './dto/election-results.dto';
import { ElectionResultsService } from './election-results.service';

@Controller('elections')
@UseGuards(AuthGuard('jwt'))
export class ElectionResultsController {
  constructor(private readonly results: ElectionResultsService) {}

  @Post('cycles/:id/ballot-method')
  @UseGuards(IecCommissionerGuard, PermissionsGuard)
  @Permissions('elections.iec.commissioner')
  configureBallotMethod(@Param('id') id: string, @Body() body: ConfigureBallotMethodDto, @Request() req: AuthenticatedRequest) {
    return this.results.configureBallotMethod(req.user.organizationId, req.user.id, id, body);
  }

  @Post('cycles/:id/start-campaign')
  @UseGuards(IecCommissionerGuard, PermissionsGuard)
  @Permissions('elections.iec.commissioner')
  startCampaign(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.results.startCampaign(req.user.organizationId, req.user.id, id);
  }

  @Post('cycles/:id/open-voting')
  @UseGuards(IecCommissionerGuard, PermissionsGuard)
  @Permissions('elections.iec.commissioner')
  openVoting(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.results.openVoting(req.user.organizationId, req.user.id, id);
  }

  @Post('cycles/:id/close-voting')
  @UseGuards(IecCommissionerGuard, PermissionsGuard)
  @Permissions('elections.iec.commissioner')
  closeVoting(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.results.closeVoting(req.user.organizationId, req.user.id, id);
  }

  @Post('cycles/:id/tally')
  @UseGuards(IecCommissionerGuard, PermissionsGuard)
  @Permissions('elections.iec.commissioner')
  recordTally(@Param('id') id: string, @Body() body: RecordElectionTallyDto, @Request() req: AuthenticatedRequest) {
    return this.results.recordTally(req.user.organizationId, req.user.id, id, body);
  }

  @Get('cycles/:id/tally')
  @UseGuards(PermissionsGuard)
  @Permissions('elections.results.view')
  getTally(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.results.getTally(req.user.organizationId, id);
  }

  @Post('cycles/:id/petitions')
  filePetition(@Param('id') id: string, @Body() body: FileElectionPetitionDto, @Request() req: AuthenticatedRequest) {
    return this.results.filePetition(req.user.organizationId, req.user.id, id, body);
  }

  @Get('cycles/:id/petitions')
  @UseGuards(PermissionsGuard)
  @Permissions('elections.results.view')
  listPetitions(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.results.listPetitions(req.user.organizationId, id);
  }

  @Post('petitions/:id/conflict-declaration')
  @UseGuards(IecCommissionerGuard, PermissionsGuard)
  @Permissions('elections.iec.commissioner')
  declarePetitionConflict(@Param('id') id: string, @Body() body: DeclarePetitionConflictDto, @Request() req: AuthenticatedRequest) {
    return this.results.declarePetitionConflict(req.user.organizationId, req.user.id, id, body);
  }

  @Post('petitions/:id/determination')
  @UseGuards(IecCommissionerGuard, PermissionsGuard)
  @Permissions('elections.iec.commissioner')
  determinePetition(@Param('id') id: string, @Body() body: DetermineElectionPetitionDto, @Request() req: AuthenticatedRequest) {
    return this.results.determinePetition(req.user.organizationId, req.user.id, id, body);
  }

  @Post('cycles/:id/finalize-results')
  @UseGuards(IecCommissionerGuard, PermissionsGuard)
  @Permissions('elections.results.finalize')
  finalizeResults(@Param('id') id: string, @Body() body: FinalizeElectionResultsDto, @Request() req: AuthenticatedRequest) {
    return this.results.finalizeResults(req.user.organizationId, req.user.id, id, body.resolutionReference);
  }

  @Get('member/petition-cycles')
  listMemberPetitionCycles(@Request() req: AuthenticatedRequest) {
    return this.results.listMemberPetitionCycles(req.user.organizationId, req.user.id);
  }
}
