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
import { ElectionCycleDto } from './dto/election-cycle.dto';
import { ElectionCyclesService } from './election-cycles.service';

@Controller('elections/cycles')
@UseGuards(AuthGuard('jwt'))
export class ElectionCyclesController {
  constructor(private readonly cycles: ElectionCyclesService) {}

  @Get()
  @UseGuards(PermissionsGuard)
  @Permissions('elections.elections.view')
  list(@Request() req: AuthenticatedRequest) {
    return this.cycles.list(req.user.organizationId);
  }

  @Post()
  @UseGuards(PermissionsGuard)
  @Permissions('elections.elections.create')
  create(
    @Body() body: ElectionCycleDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.cycles.create(req.user.organizationId, req.user.id, body);
  }

  @Patch(':id')
  @UseGuards(PermissionsGuard)
  @Permissions('elections.elections.update')
  update(
    @Param('id') id: string,
    @Body() body: ElectionCycleDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.cycles.update(req.user.organizationId, req.user.id, id, body);
  }
}
