import {
  Body,
  Controller,
  Delete,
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

import { AssignUserRoleDto } from './dto/assign-user-role.dto';
import { CreateRoleDto } from './dto/create-role.dto';
import { UpdateRoleDto } from './dto/update-role.dto';
import { RolesService } from './roles.service';

@Controller('roles')
@UseGuards(AuthGuard('jwt'))
export class RolesController {
  constructor(private readonly rolesService: RolesService) {}

  @Get()
  @UseGuards(PermissionsGuard)
  @Permissions('users.roles.view')
  async findAll(@Request() req: AuthenticatedRequest) {
    return this.rolesService.findAll(req.user.organizationId);
  }

  @Get(':id')
  @UseGuards(PermissionsGuard)
  @Permissions('users.roles.view')
  async findOne(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.rolesService.findOne(id, req.user.organizationId);
  }

  @Post()
  @UseGuards(PermissionsGuard)
  @Permissions('users.roles.create')
  async create(
    @Body() dto: CreateRoleDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.rolesService.create(req.user.organizationId, req.user.id, dto);
  }

  @Patch(':id')
  @UseGuards(PermissionsGuard)
  @Permissions('users.roles.update')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateRoleDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.rolesService.update(
      id,
      req.user.organizationId,
      req.user.id,
      dto,
    );
  }

  @Post(':id/users/:userId')
  @UseGuards(PermissionsGuard)
  @Permissions('users.roles.assign')
  async assignUser(
    @Param('id') roleId: string,
    @Param('userId') userId: string,
    @Body() dto: AssignUserRoleDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.rolesService.assignUser(
      roleId,
      userId,
      req.user.organizationId,
      req.user.id,
      dto.startsAt,
      dto.endsAt,
      dto.authorityReference,
    );
  }

  @Delete(':id/users/:userId')
  @UseGuards(PermissionsGuard)
  @Permissions('users.roles.assign')
  async removeUser(
    @Param('id') roleId: string,
    @Param('userId') userId: string,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.rolesService.removeUser(
      roleId,
      userId,
      req.user.organizationId,
      req.user.id,
    );
  }
}
