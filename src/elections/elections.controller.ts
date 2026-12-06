import { Body, Controller, Get, Param, Post, Request, UseGuards, ForbiddenException, Query } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Permissions } from '../auth/decorators/permissions/permissions.decorator';
import { PermissionsGuard } from '../auth/guards/permissions/permissions.guard';
import { AuthenticatedRequest } from '../auth/types/authenticated-request';
import { ElectionsService } from './elections.service';
import { IecAuthorityGuard } from './guards/iec-authority.guard';

@Controller('elections')
@UseGuards(AuthGuard('jwt'))
export class ElectionsController {
  constructor(private readonly elections: ElectionsService) {}

  @Get('cycles')
  @UseGuards(PermissionsGuard)
  @Permissions('elections.elections.view')
  listCycles(@Request() req: AuthenticatedRequest) {
    return this.elections.listCycles(req.user.organizationId);
  }

  @Post('cycles')
  @UseGuards(PermissionsGuard)
  @Permissions('elections.elections.create')
  createCycle(@Body() body: any, @Request() req: AuthenticatedRequest) {
    return this.elections.createCycle(req.user.organizationId, req.user.id, body);
  }


  @Post('cycles/:id/open-nominations')
  @UseGuards(IecAuthorityGuard, PermissionsGuard)
  @Permissions('elections.iec.commissioner')
  openNominations(@Param('id') id: string, @Body() body: any, @Request() req: AuthenticatedRequest) {
    return this.elections.openNominations(req.user.organizationId, req.user.id, id, body);
  }

  @Post('cycles/:id/commission')
  @UseGuards(PermissionsGuard)
  @Permissions('elections.iec.setup')
  createCommission(@Param('id') id: string, @Body() body: any, @Request() req: AuthenticatedRequest) {
    return this.elections.createCommission(req.user.organizationId, req.user.id, id, body);
  }

  @Get('commissions/:id')
  @UseGuards(PermissionsGuard)
  @Permissions('elections.elections.view')
  getCommission(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.elections.getCommission(req.user.organizationId, id);
  }

  @Post('commissions/:id/commissioners')
  @UseGuards(PermissionsGuard)
  @Permissions('elections.iec.setup')
  replaceCommissioners(@Param('id') id: string, @Body() body: { commissioners: any[] }, @Request() req: AuthenticatedRequest) {
    return this.elections.replaceCommissioners(req.user.organizationId, req.user.id, id, body.commissioners);
  }

  @Post('commissions/:id/submit-for-ga-approval')
  @UseGuards(PermissionsGuard)
  @Permissions('elections.iec.setup')
  submitForGaApproval(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.elections.submitForGaApproval(req.user.organizationId, req.user.id, id);
  }

  @Post('commissions/:id/ga-approval')
  @UseGuards(IecAuthorityGuard, PermissionsGuard)
  @Permissions('elections.iec.approval.record')
  recordGaApproval(@Param('id') id: string, @Body() body: any, @Request() req: AuthenticatedRequest) {
    const isSuperAdmin = !req.user.isSystemOwner && (req.user.userRoles?.some((item) => item.role.code === 'SUPER_ADMINISTRATOR') ?? false);
    if (isSuperAdmin) throw new ForbiddenException({ code: 'SUPER_ADMIN_HAS_NO_IEC_DECISION_AUTHORITY' });
    return this.elections.recordGaApproval(req.user.organizationId, req.user.id, id, body, isSuperAdmin);
  }

  @Post('commissions/:id/internal-leadership')
  @UseGuards(IecAuthorityGuard, PermissionsGuard)
  @Permissions('elections.iec.commissioner')
  electInternalOffice(@Param('id') id: string, @Body() body: {
    commissionerId: string; office: 'CHAIRPERSON' | 'VICE_CHAIRPERSON' | 'SECRETARY';
    electionDate: string; resolutionReference: string; votersPresent: number;
    votesFor: number; votesAgainst: number; abstentions: number;
  }, @Request() req: AuthenticatedRequest) {
    return this.elections.electInternalOffice(req.user.organizationId, req.user.id, id, body);
  }

  @Post('commissions/:id/close')
  @UseGuards(IecAuthorityGuard, PermissionsGuard)
  @Permissions('elections.iec.close')
  closeCommission(@Param('id') id: string, @Body() body: { reportReference: string }, @Request() req: AuthenticatedRequest) {
    return this.elections.closeCommission(req.user.organizationId, req.user.id, id, body.reportReference);
  }
  @Post('cycles/:id/ballot-method')
  @UseGuards(IecAuthorityGuard, PermissionsGuard)
  @Permissions('elections.iec.commissioner')
  configureBallotMethod(@Param('id') id: string, @Body() body: any, @Request() req: AuthenticatedRequest) {
    return this.elections.configureBallotMethod(req.user.organizationId, req.user.id, id, body);
  }

  @Post('cycles/:id/start-campaign')
  @UseGuards(IecAuthorityGuard, PermissionsGuard)
  @Permissions('elections.iec.commissioner')
  startCampaign(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.elections.startCampaign(req.user.organizationId, req.user.id, id);
  }

  @Post('cycles/:id/open-voting')
  @UseGuards(IecAuthorityGuard, PermissionsGuard)
  @Permissions('elections.iec.commissioner')
  openVoting(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.elections.openVoting(req.user.organizationId, req.user.id, id);
  }

  @Post('cycles/:id/close-voting')
  @UseGuards(IecAuthorityGuard, PermissionsGuard)
  @Permissions('elections.iec.commissioner')
  closeVoting(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.elections.closeVoting(req.user.organizationId, req.user.id, id);
  }

  @Post('cycles/:id/voter-roll/freeze')
  @UseGuards(IecAuthorityGuard, PermissionsGuard)
  @Permissions('elections.voters.roll.freeze')
  freezeVoterRoll(@Param('id') id: string, @Body() body: { cutoffAt: string; approvalReference: string }, @Request() req: AuthenticatedRequest) {
    return this.elections.freezeVoterRoll(req.user.organizationId, req.user.id, id, body);
  }

  @Get('cycles/:id/voter-roll')
  @UseGuards(PermissionsGuard)
  @Permissions('elections.voters.roll.view')
  getVoterRollSummary(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.elections.getVoterRollSummary(req.user.organizationId, id, req.user.id);
  }

  @Get('member/iec-commissions')
  listMyIecCommissions(@Request() req: AuthenticatedRequest) {
    return this.elections.listMyIecCommissions(req.user.organizationId, req.user.id);
  }

  @Get('member/eligibility')
  getMemberEligibility(@Request() req: AuthenticatedRequest) {
    return this.elections.getMyEligibility(req.user.organizationId, req.user.id);
  }

  @Get('member/open-cycles')
  listMemberCycles(@Request() req: AuthenticatedRequest) {
    return this.elections.listMemberCycles(req.user.organizationId);
  }

  @Get('member/elective-positions')
  listElectivePositions(@Request() req: AuthenticatedRequest) {
    return this.elections.listElectivePositions(req.user.organizationId);
  }

  @Get('member/running-mate')
  lookupRunningMate(@Query('memberNumber') memberNumber: string, @Request() req: AuthenticatedRequest) {
    return this.elections.lookupEligibleRunningMate(req.user.organizationId, memberNumber);
  }

  @Get('applications/mine')
  listMyApplications(@Request() req: AuthenticatedRequest) {
    return this.elections.listMyApplicationsForUser(req.user.organizationId, req.user.id);
  }

  @Post('cycles/:id/applications')
  submitApplication(@Param('id') id: string, @Body() body: any, @Request() req: AuthenticatedRequest) {
    return this.elections.submitMyApplication(req.user.organizationId, req.user.id, id, body);
  }

  @Get('cycles/:id/applications')
  @UseGuards(PermissionsGuard)
  @Permissions('elections.candidates.view')
  listApplications(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.elections.listApplications(req.user.organizationId, id);
  }

  @Post('applications/:id/review')
  @UseGuards(IecAuthorityGuard, PermissionsGuard)
  @Permissions('elections.candidates.review')
  reviewApplication(@Param('id') id: string, @Body() body: any, @Request() req: AuthenticatedRequest) {
    return this.elections.reviewApplication(req.user.organizationId, req.user.id, id, body.status, body.reason);
  }

  @Post('cycles/:id/tally')
  @UseGuards(IecAuthorityGuard, PermissionsGuard)
  @Permissions('elections.iec.commissioner')
  recordTally(@Param('id') id: string, @Body() body: any, @Request() req: AuthenticatedRequest) {
    return this.elections.recordTally(req.user.organizationId, req.user.id, id, body);
  }

  @Get('cycles/:id/tally')
  @UseGuards(PermissionsGuard)
  @Permissions('elections.elections.view')
  getTally(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.elections.getTally(req.user.organizationId, id);
  }

  @Post('cycles/:id/petitions')
  filePetition(@Param('id') id: string, @Body() body: any, @Request() req: AuthenticatedRequest) {
    return this.elections.filePetition(req.user.organizationId, req.user.id, id, body);
  }

  @Get('cycles/:id/petitions')
  @UseGuards(PermissionsGuard)
  @Permissions('elections.petitions.view')
  listPetitions(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.elections.listPetitions(req.user.organizationId, id);
  }

  @Post('petitions/:id/conflict-declaration')
  @UseGuards(IecAuthorityGuard, PermissionsGuard)
  @Permissions('elections.iec.commissioner')
  declarePetitionConflict(@Param('id') id: string, @Body() body: any, @Request() req: AuthenticatedRequest) {
    return this.elections.declarePetitionConflict(req.user.organizationId, req.user.id, id, body);
  }

  @Post('petitions/:id/determination')
  @UseGuards(IecAuthorityGuard, PermissionsGuard)
  @Permissions('elections.iec.commissioner')
  determinePetition(@Param('id') id: string, @Body() body: any, @Request() req: AuthenticatedRequest) {
    return this.elections.determinePetition(req.user.organizationId, req.user.id, id, body);
  }

  @Post('cycles/:id/finalize-results')
  @UseGuards(IecAuthorityGuard, PermissionsGuard)
  @Permissions('elections.iec.commissioner')
  finalizeResults(@Param('id') id: string, @Body() body: { resolutionReference: string }, @Request() req: AuthenticatedRequest) {
    return this.elections.finalizeResults(req.user.organizationId, req.user.id, id, body.resolutionReference);
  }

  @Post('cycles/:id/oath-completion')
  @UseGuards(IecAuthorityGuard, PermissionsGuard)
  @Permissions('elections.iec.commissioner')
  recordOathCompletion(@Param('id') id: string, @Body() body: { evidenceReference: string }, @Request() req: AuthenticatedRequest) {
    return this.elections.recordOathCompletion(req.user.organizationId, req.user.id, id, body.evidenceReference);
  }

  @Post('cycles/:id/assumption')
  @UseGuards(IecAuthorityGuard, PermissionsGuard)
  @Permissions('elections.iec.commissioner')
  recordAssumption(@Param('id') id: string, @Body() body: { evidenceReference: string }, @Request() req: AuthenticatedRequest) {
    return this.elections.recordAssumption(req.user.organizationId, req.user.id, id, body.evidenceReference);
  }

  @Get('member/petition-cycles')
  listMemberPetitionCycles(@Request() req: AuthenticatedRequest) {
    return this.elections.listMemberPetitionCycles(req.user.organizationId, req.user.id);
  }

}
