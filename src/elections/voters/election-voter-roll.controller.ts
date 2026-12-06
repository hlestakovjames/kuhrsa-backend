import {
  Controller,
  Get,
  Param,
  Post,
  Body,
  Request,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Permissions } from '../../auth/decorators/permissions/permissions.decorator';
import { PermissionsGuard } from '../../auth/guards/permissions/permissions.guard';
import { AuthenticatedRequest } from '../../auth/types/authenticated-request';
import { IecCommissionerGuard } from '../iec/iec-commissioner.guard';
import { FreezeVoterRollDto } from './dto/freeze-voter-roll.dto';
import { ElectionVoterRollService } from './election-voter-roll.service';

@Controller('elections')
@UseGuards(AuthGuard('jwt'))
export class ElectionVoterRollController {
  constructor(private readonly voterRoll: ElectionVoterRollService) {}

  @Get('cycles/:id/voter-roll')
  @UseGuards(IecCommissionerGuard, PermissionsGuard)
  @Permissions('elections.voters.view')
  getSummary(
    @Param('id') id: string,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.voterRoll.getSummary(req.user.organizationId, id);
  }

  @Post('cycles/:id/voter-roll/freeze')
  @UseGuards(IecCommissionerGuard, PermissionsGuard)
  @Permissions('elections.voters.roll.freeze')
  freeze(
    @Param('id') id: string,
    @Body() body: FreezeVoterRollDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.voterRoll.freeze(
      req.user.organizationId,
      req.user.id,
      id,
      body,
    );
  }
}
