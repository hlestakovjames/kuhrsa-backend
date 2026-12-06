import {
  Body,
  Controller,
  Param,
  Get,
  Post,
  Request,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

import { Permissions } from '../auth/decorators/permissions/permissions.decorator';
import { PermissionsGuard } from '../auth/guards/permissions/permissions.guard';
import { AuthenticatedRequest } from '../auth/types/authenticated-request';

import { ActivateMemberDto } from './dto/activate-member.dto';
import { LookupMemberActivationDto } from './dto/lookup-member-activation.dto';
import { VerifyMemberActivationDto } from './dto/verify-member-activation.dto';
import { MembersService } from './members.service';

@Controller('membership-activation')
export class MemberActivationController {
  constructor(private readonly membersService: MembersService) {}

  @Post('lookup')
  async lookup(@Body() dto: LookupMemberActivationDto) {
    return this.membersService.lookupActivationEligibility(
      dto.identifier,
      dto.email,
      dto.phone,
    );
  }

  @Post('verify')
  async verify(@Body() dto: VerifyMemberActivationDto) {
    return this.membersService.verifyActivation(
      dto.token,
      dto.memberNumber,
      dto.firstName,
      dto.lastName,
      dto.email,
    );
  }

  @Post()
  async activate(@Body() dto: ActivateMemberDto) {
    return this.membersService.activateByToken(dto.token, dto.password);
  }

  @Get('bulk-summary')
  @UseGuards(AuthGuard('jwt'), PermissionsGuard)
  @Permissions('communication.notifications.manage')
  async bulkSummary(@Request() req: AuthenticatedRequest) {
    return this.membersService.getBulkActivationSummary(
      req.user.organizationId,
    );
  }

  @Post('bulk-revoke')
  @UseGuards(AuthGuard('jwt'), PermissionsGuard)
  @Permissions('communication.notifications.manage')
  async bulkRevoke(@Request() req: AuthenticatedRequest) {
    return this.membersService.bulkRevokeActivationLinks(
      req.user.organizationId,
      req.user.id,
    );
  }

  @Post('bulk-resend')
  @UseGuards(AuthGuard('jwt'), PermissionsGuard)
  @Permissions('communication.notifications.manage')
  async bulkResend(@Request() req: AuthenticatedRequest) {
    return this.membersService.bulkResendActivationEmails(
      req.user.organizationId,
      req.user.id,
    );
  }

  @Post(':id/revoke')
  @UseGuards(AuthGuard('jwt'), PermissionsGuard)
  @Permissions('membership.activation.process')
  async revoke(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.membersService.revokeActivation(
      id,
      req.user.organizationId,
      req.user.id,
    );
  }

  @Post(':id/resend')
  @UseGuards(AuthGuard('jwt'), PermissionsGuard)
  @Permissions('membership.activation.process')
  async resend(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.membersService.resendActivation(
      id,
      req.user.organizationId,
      req.user.id,
    );
  }
}
