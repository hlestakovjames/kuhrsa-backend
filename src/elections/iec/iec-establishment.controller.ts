import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Permissions } from '../../auth/decorators/permissions/permissions.decorator';
import { PermissionsGuard } from '../../auth/guards/permissions/permissions.guard';
import { AuthenticatedRequest } from '../../auth/types/authenticated-request';
import { CommissionerGaDecisionDto } from './dto/commissioner-ga-decision.dto';
import { ElectInternalOfficeDto } from './dto/elect-internal-office.dto';
import { CreateIecDto } from './dto/create-iec.dto';
import { NominateCommissionersDto } from './dto/nominate-commissioners.dto';
import { ReplaceRejectedCommissionerDto } from './dto/replace-rejected-commissioner.dto';
import { GaDecisionAuthorityGuard } from './ga-decision-authority.guard';
import { IecCommissionerGuard } from './iec-commissioner.guard';
import { IecEstablishmentService } from './iec-establishment.service';

@Controller('elections')
@UseGuards(AuthGuard('jwt'))
export class IecEstablishmentController {
  constructor(private readonly iec: IecEstablishmentService) {}

  @Get('iec/cycles')
  @UseGuards(PermissionsGuard)
  @Permissions('elections.iec.setup')
  listCyclesForSetup(@Request() req: AuthenticatedRequest) {
    return this.iec.listCyclesForSetup(req.user.organizationId);
  }

  @Post('cycles/:cycleId/commission')
  @UseGuards(PermissionsGuard)
  @Permissions('elections.iec.setup')
  create(
    @Param('cycleId') cycleId: string,
    @Body() body: CreateIecDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.iec.createCommission(req.user.organizationId, req.user.id, cycleId, body);
  }

  @Get('cycles/:cycleId/commission')
  @UseGuards(PermissionsGuard)
  @Permissions('elections.iec.setup')
  getForCycle(@Param('cycleId') cycleId: string, @Request() req: AuthenticatedRequest) {
    return this.iec.listForCycle(req.user.organizationId, cycleId);
  }

  @Post('commissions/:commissionId/commissioners')
  @UseGuards(PermissionsGuard)
  @Permissions('elections.iec.setup')
  nominate(
    @Param('commissionId') commissionId: string,
    @Body() body: NominateCommissionersDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.iec.replaceCommissioners(req.user.organizationId, req.user.id, commissionId, body);
  }

  @Post('commissions/:commissionId/commissioners/:commissionerId/replace')
  @UseGuards(PermissionsGuard)
  @Permissions('elections.iec.setup')
  replaceUnapprovedNominee(
    @Param('commissionId') commissionId: string,
    @Param('commissionerId') commissionerId: string,
    @Body() body: ReplaceRejectedCommissionerDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.iec.replaceUnapprovedCommissioner(
      req.user.organizationId, req.user.id, commissionId, commissionerId, body.memberNumber,
    );
  }

  @Post('commissions/:commissionId/submit-for-ga-approval')
  @UseGuards(PermissionsGuard)
  @Permissions('elections.iec.setup')
  submit(@Param('commissionId') commissionId: string, @Request() req: AuthenticatedRequest) {
    return this.iec.submitForGaApproval(req.user.organizationId, req.user.id, commissionId);
  }

  @Get('commissions/pending-ga-approval')
  @UseGuards(GaDecisionAuthorityGuard, PermissionsGuard)
  @Permissions('elections.iec.approval.record')
  pending(@Request() req: AuthenticatedRequest) {
    return this.iec.listPendingGaApproval(req.user.organizationId);
  }

  @Post('commissions/:commissionId/commissioners/:commissionerId/ga-decision')
  @UseGuards(GaDecisionAuthorityGuard, PermissionsGuard)
  @Permissions('elections.iec.approval.record')
  decide(
    @Param('commissionId') commissionId: string,
    @Param('commissionerId') commissionerId: string,
    @Body() body: CommissionerGaDecisionDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.iec.recordCommissionerDecision(
      req.user.organizationId, req.user.id, commissionId, commissionerId, body,
    );
  }

  @Get('commissions/:commissionId')
  @UseGuards(PermissionsGuard)
  @Permissions('elections.iec.setup')
  get(
    @Param('commissionId') commissionId: string,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.iec.getCommission(req.user.organizationId, commissionId);
  }


  @Post('commissions/:commissionId/internal-leadership')
  @UseGuards(IecCommissionerGuard)
  electInternalOffice(
    @Param('commissionId') commissionId: string,
    @Body() body: ElectInternalOfficeDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.iec.electInternalOffice(
      req.user.organizationId, req.user.id, commissionId, body,
    );
  }

  @Get('member/iec-commissions')
  listMine(@Request() req: AuthenticatedRequest) {
    return this.iec.listMyActiveCommissions(req.user.organizationId, req.user.id);
  }
}
