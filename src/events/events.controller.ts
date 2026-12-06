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
import { QrCheckInDto } from './dto/qr-check-in.dto';
import { CreateEventDocumentUploadDto } from './dto/event-document-upload.dto';
import { ManageEventParticipantDto } from './dto/manage-event-participant.dto';
import { UpdateVenueDto } from './dto/update-venue.dto';
import { CreateEventTaskDto, UpdateEventTaskDto, CreateEventLogisticsDto, UpdateEventLogisticsDto, CreateEventDocumentDto, IssueCertificateDto, RevokeCertificateDto } from './dto/event-operations.dto';
import { EventsService } from './events.service';
import { EventDocumentVisibility } from '../../generated/prisma/client';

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

  @Get('member/certificates')
  myCertificates(@Request() req: AuthenticatedRequest) {
    if (!req.user.member?.id) throw new BadRequestException('A linked member profile is required to view event certificates.');
    return this.eventsService.findMyCertificates(req.user.organizationId, req.user.member.id);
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
    return this.eventsService.createVenue(req.user.organizationId, req.user.id, dto);
  }

  @Patch('venues/:venueId')
  @UseGuards(PermissionsGuard)
  @Permissions('events.venues.manage')
  updateVenue(@Param('venueId') venueId: string, @Request() req: AuthenticatedRequest, @Body() dto: UpdateVenueDto) {
    return this.eventsService.updateVenue(req.user.organizationId, req.user.id, venueId, dto);
  }

  @Post('venues/:venueId/deactivate')
  @UseGuards(PermissionsGuard)
  @Permissions('events.venues.manage')
  deactivateVenue(@Param('venueId') venueId: string, @Request() req: AuthenticatedRequest) {
    return this.eventsService.deactivateVenue(req.user.organizationId, req.user.id, venueId);
  }

  @Post('venues/:venueId/reactivate')
  @UseGuards(PermissionsGuard)
  @Permissions('events.venues.manage')
  reactivateVenue(@Param('venueId') venueId: string, @Request() req: AuthenticatedRequest) {
    return this.eventsService.reactivateVenue(req.user.organizationId, req.user.id, venueId);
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

  @Post(':id/complete')
  @UseGuards(PermissionsGuard)
  @Permissions('events.events.update')
  complete(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.eventsService.complete(req.user.organizationId, req.user.id, id);
  }

  @Get(':id/tasks')
  @UseGuards(PermissionsGuard)
  @Permissions('events.tasks.view')
  tasks(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.eventsService.listTasks(req.user.organizationId, id);
  }

  @Post(':id/tasks')
  @UseGuards(PermissionsGuard)
  @Permissions('events.tasks.manage')
  createTask(@Param('id') id: string, @Request() req: AuthenticatedRequest, @Body() dto: CreateEventTaskDto) {
    return this.eventsService.createTask(req.user.organizationId, req.user.id, id, dto);
  }

  @Patch(':id/tasks/:taskId')
  @UseGuards(PermissionsGuard)
  @Permissions('events.tasks.manage')
  updateTask(@Param('id') id: string, @Param('taskId') taskId: string, @Request() req: AuthenticatedRequest, @Body() dto: UpdateEventTaskDto) {
    return this.eventsService.updateTask(req.user.organizationId, req.user.id, id, taskId, dto);
  }

  @Post(':id/tasks/:taskId/delete')
  @UseGuards(PermissionsGuard)
  @Permissions('events.tasks.manage')
  deleteTask(@Param('id') id: string, @Param('taskId') taskId: string, @Request() req: AuthenticatedRequest) {
    return this.eventsService.deleteTask(req.user.organizationId, req.user.id, id, taskId);
  }

  @Get(':id/logistics')
  @UseGuards(PermissionsGuard)
  @Permissions('events.logistics.view')
  logistics(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.eventsService.listLogistics(req.user.organizationId, id);
  }

  @Post(':id/logistics')
  @UseGuards(PermissionsGuard)
  @Permissions('events.logistics.manage')
  createLogistics(@Param('id') id: string, @Request() req: AuthenticatedRequest, @Body() dto: CreateEventLogisticsDto) {
    return this.eventsService.createLogistics(req.user.organizationId, req.user.id, id, dto);
  }

  @Patch(':id/logistics/:itemId')
  @UseGuards(PermissionsGuard)
  @Permissions('events.logistics.manage')
  updateLogistics(@Param('id') id: string, @Param('itemId') itemId: string, @Request() req: AuthenticatedRequest, @Body() dto: UpdateEventLogisticsDto) {
    return this.eventsService.updateLogistics(req.user.organizationId, req.user.id, id, itemId, dto);
  }

  @Post(':id/logistics/:itemId/delete')
  @UseGuards(PermissionsGuard)
  @Permissions('events.logistics.manage')
  deleteLogistics(@Param('id') id: string, @Param('itemId') itemId: string, @Request() req: AuthenticatedRequest) {
    return this.eventsService.deleteLogistics(req.user.organizationId, req.user.id, id, itemId);
  }

  @Get(':id/documents')
  @UseGuards(PermissionsGuard)
  @Permissions('events.documents.view')
  documents(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.eventsService.listDocuments(req.user.organizationId, id, EventDocumentVisibility.INTERNAL);
  }

  @Get(':id/member-documents')
  memberDocuments(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    if (!req.user.member?.id) throw new BadRequestException('A linked member profile is required to view participant documents.');
    return this.eventsService.listParticipantDocuments(req.user.organizationId, id, req.user.member.id);
  }

  @Get(':id/member-documents/:documentId/download-url')
  memberDocumentDownloadUrl(@Param('id') id: string, @Param('documentId') documentId: string, @Request() req: AuthenticatedRequest) {
    if (!req.user.member?.id) throw new BadRequestException('A linked member profile is required to download participant documents.');
    return this.eventsService.getParticipantDocumentDownloadUrl(req.user.organizationId, id, req.user.member.id, documentId);
  }

  @Get(':id/documents/participants')
  @UseGuards(PermissionsGuard)
  @Permissions('events.documents.participants.view')
  participantDocuments(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.eventsService.listDocuments(req.user.organizationId, id, EventDocumentVisibility.PARTICIPANTS);
  }

  @Get(':id/documents/public')
  @UseGuards(PermissionsGuard)
  @Permissions('events.documents.public.view')
  publicDocuments(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.eventsService.listDocuments(req.user.organizationId, id, EventDocumentVisibility.PUBLIC);
  }

  @Post(':id/documents')
  @UseGuards(PermissionsGuard)
  @Permissions('events.documents.manage')
  registerDocument(@Param('id') id: string, @Request() req: AuthenticatedRequest, @Body() dto: CreateEventDocumentDto) {
    return this.eventsService.registerDocument(req.user.organizationId, req.user.id, id, dto);
  }

  @Post(':id/documents/upload-url')
  @UseGuards(PermissionsGuard)
  @Permissions('events.documents.manage')
  documentUploadUrl(@Param('id') id: string, @Request() req: AuthenticatedRequest, @Body() dto: CreateEventDocumentUploadDto) {
    return this.eventsService.createDocumentUploadUrl(req.user.organizationId, id, dto);
  }

  @Get(':id/documents/:documentId/download-url')
  @UseGuards(PermissionsGuard)
  @Permissions('events.documents.view')
  documentDownloadUrl(@Param('id') id: string, @Param('documentId') documentId: string, @Request() req: AuthenticatedRequest) {
    return this.eventsService.getDocumentDownloadUrl(req.user.organizationId, id, documentId, EventDocumentVisibility.INTERNAL);
  }

  @Get(':id/documents/:documentId/participant-download-url')
  @UseGuards(PermissionsGuard)
  @Permissions('events.documents.participants.view')
  participantDocumentDownloadUrl(@Param('id') id: string, @Param('documentId') documentId: string, @Request() req: AuthenticatedRequest) {
    return this.eventsService.getDocumentDownloadUrl(req.user.organizationId, id, documentId, EventDocumentVisibility.PARTICIPANTS);
  }

  @Get(':id/documents/:documentId/public-download-url')
  @UseGuards(PermissionsGuard)
  @Permissions('events.documents.public.view')
  publicDocumentDownloadUrl(@Param('id') id: string, @Param('documentId') documentId: string, @Request() req: AuthenticatedRequest) {
    return this.eventsService.getDocumentDownloadUrl(req.user.organizationId, id, documentId, EventDocumentVisibility.PUBLIC);
  }

  @Post(':id/documents/:documentId/delete-record')
  @UseGuards(PermissionsGuard)
  @Permissions('events.documents.manage')
  removeDocumentRecord(@Param('id') id: string, @Param('documentId') documentId: string, @Request() req: AuthenticatedRequest) {
    return this.eventsService.removeDocumentRecord(req.user.organizationId, req.user.id, id, documentId);
  }

  @Get(':id/certificates')
  @UseGuards(PermissionsGuard)
  @Permissions('events.certificates.view')
  certificates(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.eventsService.listCertificates(req.user.organizationId, id);
  }

  @Post(':id/certificates')
  @UseGuards(PermissionsGuard)
  @Permissions('events.certificates.issue')
  issueCertificate(@Param('id') id: string, @Request() req: AuthenticatedRequest, @Body() dto: IssueCertificateDto) {
    return this.eventsService.issueCertificate(req.user.organizationId, req.user.id, id, dto);
  }

  @Post('certificates/:certificateId/revoke')
  @UseGuards(PermissionsGuard)
  @Permissions('events.certificates.revoke')
  revokeCertificate(@Param('certificateId') certificateId: string, @Request() req: AuthenticatedRequest, @Body() dto: RevokeCertificateDto) {
    return this.eventsService.revokeCertificate(req.user.organizationId, req.user.id, certificateId, dto.reason);
  }

  @Get(':id/report')
  @UseGuards(PermissionsGuard)
  @Permissions('events.reports.view')
  report(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.eventsService.eventReport(req.user.organizationId, id);
  }

  @Get(':id/qr-token')
  qrToken(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    if (!req.user.member?.id) throw new BadRequestException('A linked member profile is required to obtain an event QR credential.');
    return this.eventsService.issueQrToken(req.user.organizationId, req.user.member.id, id);
  }

  @Post(':id/qr-check-in')
  @UseGuards(PermissionsGuard)
  @Permissions('events.qr_checkin.scan')
  qrCheckIn(@Param('id') id: string, @Request() req: AuthenticatedRequest, @Body() dto: QrCheckInDto) {
    return this.eventsService.checkInWithQr(req.user.organizationId, req.user.id, id, dto);
  }

  @Post(':id/participants')
  @UseGuards(PermissionsGuard)
  @Permissions('events.participants.manage')
  addParticipant(@Param('id') id: string, @Request() req: AuthenticatedRequest, @Body() dto: ManageEventParticipantDto) {
    return this.eventsService.addParticipant(req.user.organizationId, req.user.id, id, dto);
  }

  @Post(':id/participants/:memberId/cancel')
  @UseGuards(PermissionsGuard)
  @Permissions('events.participants.manage')
  removeParticipant(@Param('id') id: string, @Param('memberId') memberId: string, @Request() req: AuthenticatedRequest) {
    return this.eventsService.removeParticipant(req.user.organizationId, req.user.id, id, memberId);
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
