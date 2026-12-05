import { Body, Controller, Get, Headers, Param, Post, Request, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Permissions } from '../auth/decorators/permissions/permissions.decorator';
import { PermissionsGuard } from '../auth/guards/permissions/permissions.guard';
import { AuthenticatedRequest } from '../auth/types/authenticated-request';
import { CreateMemberServiceRequestDto } from './dto/create-member-service-request.dto';
import { CreateMemberServiceDefinitionDto } from './dto/create-member-service-definition.dto';
import { UpdateMemberServiceRequestStatusDto } from './dto/update-member-service-request-status.dto';
import { MemberServicesService } from './member-services.service';

@Controller('member-services')
@UseGuards(AuthGuard('jwt'))
export class MemberServicesController {
  constructor(private readonly service: MemberServicesService) {}

  @Get('catalogue')
  getCatalogue(@Request() req: AuthenticatedRequest) {
    return this.service.getCatalogue(req.user.id, req.user.organizationId);
  }

  @Get('requests/me')
  getMyRequests(@Request() req: AuthenticatedRequest) {
    return this.service.getMyRequests(req.user.id, req.user.organizationId);
  }

  @Get('requests/me/:id')
  getMyRequest(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.service.getMyRequest(req.user.id, req.user.organizationId, id);
  }

  @Post('requests')
  createRequest(@Body() dto: CreateMemberServiceRequestDto, @Headers('idempotency-key') key: string | undefined, @Request() req: AuthenticatedRequest) {
    return this.service.createRequest(req.user.id, req.user.organizationId, key, dto);
  }

  @Get('requests')
  @UseGuards(PermissionsGuard)
  @Permissions('member-services.requests.manage')
  findAllRequests(@Request() req: AuthenticatedRequest) {
    return this.service.findAllRequests(req.user.organizationId);
  }

  @Post('requests/:id/status')
  @UseGuards(PermissionsGuard)
  @Permissions('member-services.requests.manage')
  updateRequestStatus(@Param('id') id: string, @Body() dto: UpdateMemberServiceRequestStatusDto, @Request() req: AuthenticatedRequest) {
    return this.service.updateRequestStatus(id, req.user.organizationId, req.user.id, dto);
  }

  @Post('catalogue')
  @UseGuards(PermissionsGuard)
  @Permissions('member-services.catalogue.manage')
  createDefinition(@Body() dto: CreateMemberServiceDefinitionDto, @Request() req: AuthenticatedRequest) {
    return this.service.createDefinition(req.user.organizationId, req.user.id, dto);
  }
}
