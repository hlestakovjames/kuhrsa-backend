import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Permissions } from '../../auth/decorators/permissions/permissions.decorator';
import { PermissionsGuard } from '../../auth/guards/permissions/permissions.guard';
import { AuthenticatedRequest } from '../../auth/types/authenticated-request';
import { IecCommissionerGuard } from '../iec/iec-commissioner.guard';
import { ElectionApplicationsService } from './election-applications.service';
import { ReviewElectionApplicationDto } from './dto/review-election-application.dto';
import { SubmitElectionApplicationDto } from './dto/submit-election-application.dto';

@Controller('elections')
@UseGuards(AuthGuard('jwt'))
export class ElectionApplicationsController {
  constructor(private readonly applications: ElectionApplicationsService) {}

  @Get('member/eligibility')
  getMyEligibility(@Request() req: AuthenticatedRequest) {
    return this.applications.getMyEligibility(req.user.organizationId, req.user.id);
  }

  @Get('member/open-cycles')
  listOpenCycles(@Request() req: AuthenticatedRequest) {
    return this.applications.listOpenCycles(req.user.organizationId);
  }

  @Get('member/elective-positions')
  listElectivePositions(@Request() req: AuthenticatedRequest) {
    return this.applications.listElectivePositions(req.user.organizationId);
  }

  @Get('member/running-mate')
  lookupRunningMate(
    @Query('memberNumber') memberNumber: string,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.applications.lookupRunningMate(
      req.user.organizationId,
      req.user.id,
      memberNumber,
    );
  }

  @Get('applications/mine')
  listMyApplications(@Request() req: AuthenticatedRequest) {
    return this.applications.listMyApplications(req.user.organizationId, req.user.id);
  }

  @Post('cycles/:id/applications')
  submitApplication(
    @Param('id') id: string,
    @Body() body: SubmitElectionApplicationDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.applications.submitMyApplication(
      req.user.organizationId,
      req.user.id,
      id,
      body,
    );
  }

  @Get('cycles/:id/applications')
  @UseGuards(IecCommissionerGuard, PermissionsGuard)
  @Permissions('elections.candidates.view')
  listApplications(
    @Param('id') id: string,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.applications.listApplications(req.user.organizationId, req.user.id, id);
  }

  @Post('applications/:id/review')
  @UseGuards(IecCommissionerGuard, PermissionsGuard)
  @Permissions('elections.candidates.review', 'elections.candidates.approve')
  reviewApplication(
    @Param('id') id: string,
    @Body() body: ReviewElectionApplicationDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.applications.reviewApplication(
      req.user.organizationId,
      req.user.id,
      id,
      body.status,
      body.reason,
    );
  }
}
