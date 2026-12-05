import { Body, Controller, Get, Param, Post, Query, Request, UseGuards } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { Permissions } from '../auth/decorators/permissions/permissions.decorator';
import { PermissionsGuard } from '../auth/guards/permissions/permissions.guard';
import { AuthenticatedRequest } from '../auth/types/authenticated-request';
import { CreateCorrespondenceDto } from './dto/create-correspondence.dto';
import { UpdateCorrespondenceStatusDto } from './dto/update-correspondence-status.dto';
import { SecretariatService } from './secretariat.service';

@Controller('secretariat')
@UseGuards(AuthGuard('jwt'))
export class SecretariatController {
  constructor(private readonly service: SecretariatService) {}

  @Get('correspondence')
  @UseGuards(PermissionsGuard)
  @Permissions('secretariat.correspondence.view')
  listCorrespondence(@Request() req: AuthenticatedRequest, @Query('direction') direction?: string) {
    return this.service.listCorrespondence(req.user.organizationId, direction);
  }

  @Post('correspondence')
  @UseGuards(PermissionsGuard)
  @Permissions('secretariat.correspondence.manage')
  createCorrespondence(@Body() dto: CreateCorrespondenceDto, @Request() req: AuthenticatedRequest) {
    return this.service.createCorrespondence(req.user.organizationId, req.user.id, dto);
  }

  @Post('correspondence/:id/status')
  @UseGuards(PermissionsGuard)
  @Permissions('secretariat.correspondence.manage')
  updateCorrespondenceStatus(@Param('id') id: string, @Body() dto: UpdateCorrespondenceStatusDto, @Request() req: AuthenticatedRequest) {
    return this.service.updateCorrespondenceStatus(id, req.user.organizationId, req.user.id, dto);
  }
}
