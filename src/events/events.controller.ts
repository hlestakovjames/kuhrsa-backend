import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { EventKind, EventStatus } from '../../generated/prisma/client';
import { Permissions } from '../auth/decorators/permissions/permissions.decorator';
import { PermissionsGuard } from '../auth/guards/permissions/permissions.guard';
import { AuthenticatedRequest } from '../auth/types/authenticated-request';
import { CheckInDto, CreateEventDto, CreateVenueDto, UpdateEventDto } from './dto/event.dto';
import { EventsService } from './events.service';

@Controller('events')
@UseGuards(AuthGuard('jwt'))
export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Get('discover')
  discover(@Request() req: AuthenticatedRequest, @Query('kind') kind?: string) {
    return this.eventsService.findPublished(req.user.organizationId, this.parseKind(kind));
  }

  private parseKind(value?: string): EventKind | undefined {
    if (value === undefined) return undefined;
    if (!Object.values(EventKind).includes(value as EventKind)) {
      throw new BadRequestException('Invalid event kind filter.');
    }
    return value as EventKind;
  }

  private parseStatus(value?: string): EventStatus | undefined {
    if (value === undefined) return undefined;
    if (!Object.values(EventStatus).includes(value as EventStatus)) {
      throw new BadRequestException('Invalid event status filter.');
    }
    return value as EventStatus;
  }

  @Get('member/registrations')
  myRegistrations(@Request() req: AuthenticatedRequest) {
    if (!req.user.member?.id) return [];
    return this.eventsService.findMyRegistrations(req.user.organizationId, req.user.member.id);
  }

  @Post(':id/register')
  register(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    if (!req.user.member?.id) {
      throw new BadRequestException('A linked member profile is required to register for events.');
    }
    return this.eventsService.register(req.user.organizationId, req.user.member.id, id);
  }

  @Post(':id/cancel-registration')
  cancelRegistration(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    if (!req.user.member?.id) {
      throw new BadRequestException('A linked member profile is required to cancel event registration.');
    }
    return this.eventsService.cancelRegistration(
      req.user.organizationId,
      req.user.id,
      req.user.member.id,
      id,
    );
  }

  @Get()
  @UseGuards(PermissionsGuard)
  @Permissions('events.events.view')
  findAll(
    @Request() req: AuthenticatedRequest,
    @Query('kind') kind?: string,
    @Query('status') status?: string,
  ) {
    return this.eventsService.findAll(req.user.organizationId, {
      kind: this.parseKind(kind),
      status: this.parseStatus(status),
    });
  }

  @Get('venues')
  @UseGuards(PermissionsGuard)
  @Permissions('events.venues.view')
  findVenues(@Request() req: AuthenticatedRequest) {
    return this.eventsService.findVenues(req.user.organizationId);
  }

  @Post('venues')
  @UseGuards(PermissionsGuard)
  @Permissions('events.venues.manage')
  createVenue(@Request() req: AuthenticatedRequest, @Body() dto: CreateVenueDto) {
    return this.eventsService.createVenue(req.user.organizationId, dto);
  }

  @Get(':id')
  @UseGuards(PermissionsGuard)
  @Permissions('events.events.view')
  findOne(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.eventsService.findOne(req.user.organizationId, id);
  }

  @Post()
  @UseGuards(PermissionsGuard)
  @Permissions('events.events.create')
  create(@Request() req: AuthenticatedRequest, @Body() dto: CreateEventDto) {
    return this.eventsService.create(req.user.organizationId, req.user.id, dto);
  }

  @Patch(':id')
  @UseGuards(PermissionsGuard)
  @Permissions('events.events.update')
  update(@Param('id') id: string, @Request() req: AuthenticatedRequest, @Body() dto: UpdateEventDto) {
    return this.eventsService.update(req.user.organizationId, req.user.id, id, dto);
  }

  @Post(':id/publish')
  @UseGuards(PermissionsGuard)
  @Permissions('events.events.update')
  publish(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.eventsService.publish(req.user.organizationId, req.user.id, id);
  }

  @Post(':id/cancel')
  @UseGuards(PermissionsGuard)
  @Permissions('events.events.delete')
  cancel(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.eventsService.cancel(req.user.organizationId, req.user.id, id);
  }

  @Get(':id/attendance')
  @UseGuards(PermissionsGuard)
  @Permissions('events.attendance.view')
  attendance(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.eventsService.findAttendance(req.user.organizationId, id);
  }

  @Post(':id/check-in')
  @UseGuards(PermissionsGuard)
  @Permissions('events.attendance.manage')
  checkIn(@Param('id') id: string, @Request() req: AuthenticatedRequest, @Body() dto: CheckInDto) {
    return this.eventsService.checkIn(req.user.organizationId, req.user.id, id, dto);
  }
}
