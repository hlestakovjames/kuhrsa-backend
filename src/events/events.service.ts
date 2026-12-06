import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
  Optional,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import {
  AttendanceMethod,
  EventKind,
  EventDocumentVisibility,
  EventRegistrationStatus,
  EventStatus,
} from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CheckInDto, CreateEventDto, CreateVenueDto, UpdateEventDto } from './dto/event.dto';
import { CreateEventTaskDto, UpdateEventTaskDto, CreateEventLogisticsDto, UpdateEventLogisticsDto, CreateEventDocumentDto, IssueCertificateDto } from './dto/event-operations.dto';
import { randomUUID, createHmac, timingSafeEqual, createHash } from 'crypto';
import { CreateEventDocumentUploadDto } from './dto/event-document-upload.dto';
import { ManageEventParticipantDto } from './dto/manage-event-participant.dto';
import { UpdateVenueDto } from './dto/update-venue.dto';
import { QrCheckInDto } from './dto/qr-check-in.dto';

@Injectable()
export class EventsService implements OnModuleInit, OnModuleDestroy {
  private reminderInterval?: ReturnType<typeof setInterval>;
  private readonly logger = new Logger(EventsService.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly notificationsService?: NotificationsService,
  ) {}

  private async notifyMember(memberId: string, organizationId: string, eventId: string, eventVersion: string, subject: string, message: string) {
    if (!this.notificationsService) return;
    try {
      await this.notificationsService.notifyMemberEvent(memberId, organizationId, eventId, eventVersion, subject, message);
    } catch (error) {
      this.logger.warn('Event notification could not be queued for member ' + memberId + ': ' + (error instanceof Error ? error.message : 'Unknown error'));
    }
  }

  private async notifyRegisteredMembers(organizationId: string, eventId: string, eventVersion: string, subject: string, message: string) {
    try {
      const registrations = await this.prisma.eventRegistration.findMany({
        where: { organizationId, eventId, status: EventRegistrationStatus.REGISTERED },
        select: { memberId: true },
      });
      await Promise.all(registrations.map((registration) => this.notifyMember(
        registration.memberId, organizationId, eventId, eventVersion, subject, message,
      )));
    } catch (error) {
      this.logger.warn(
        'Event notifications could not be dispatched for ' + eventId + ': ' +
        (error instanceof Error ? error.message : 'Unknown error'),
      );
    }
  }

  onModuleInit() {
    if (process.env.EVENT_REMINDERS_ENABLED === 'false') return;
    this.reminderInterval = setInterval(() => {
      void this.processUpcomingReminders();
    }, 5 * 60 * 1000);
    this.reminderInterval.unref?.();
    void this.processUpcomingReminders();
  }

  onModuleDestroy() {
    if (this.reminderInterval) clearInterval(this.reminderInterval);
  }

  async processUpcomingReminders() {
    if (!this.notificationsService) return;
    try {
      const now = Date.now();
      const reminderWindowStart = new Date(now + (24 * 60 - 5) * 60 * 1000);
      const reminderWindowEnd = new Date(now + (24 * 60 + 5) * 60 * 1000);
      const events = await this.prisma.event.findMany({
        where: {
          status: EventStatus.PUBLISHED,
          startsAt: { gte: reminderWindowStart, lt: reminderWindowEnd },
        },
        select: {
          id: true, organizationId: true, title: true, startsAt: true,
          registrations: {
            where: { status: EventRegistrationStatus.REGISTERED },
            select: { memberId: true },
          },
        },
      });
      for (const event of events) {
        await Promise.all(event.registrations.map((registration) => this.notifyMember(
          registration.memberId, event.organizationId, event.id, 'reminder-24h',
          'Reminder: ' + event.title + ' is tomorrow',
          'This is a reminder that ' + event.title + ' starts at ' + event.startsAt.toISOString() + '. Please review the event details in KUHRSA.',
        )));
      }
    } catch (error) {
      this.logger.warn('Upcoming event reminders could not be processed: ' + (error instanceof Error ? error.message : 'Unknown error'));
    }
  }
  private validateDates(input: {
    startsAt?: string;
    endsAt?: string;
    registrationOpensAt?: string | null;
    registrationClosesAt?: string | null;
  }) {
    const startsAt = input.startsAt ? new Date(input.startsAt) : undefined;
    const endsAt = input.endsAt ? new Date(input.endsAt) : undefined;
    const opens = input.registrationOpensAt
      ? new Date(input.registrationOpensAt)
      : undefined;
    const closes = input.registrationClosesAt
      ? new Date(input.registrationClosesAt)
      : undefined;

    if (startsAt && endsAt && endsAt <= startsAt) {
      throw new BadRequestException('Event end must be after its start.');
    }
    if (opens && startsAt && opens >= startsAt) {
      throw new BadRequestException('Registration must open before the event starts.');
    }
    if (opens && closes && closes <= opens) {
      throw new BadRequestException('Registration closing must be after opening.');
    }
    if (closes && startsAt && closes > startsAt) {
      throw new BadRequestException('Registration must close no later than the event start.');
    }
  }

  async findAll(
    organizationId: string,
    filters: { kind?: EventKind; status?: EventStatus },
  ) {
    return this.prisma.event.findMany({
      where: {
        organizationId,
        ...(filters.kind ? { kind: filters.kind } : {}),
        ...(filters.status ? { status: filters.status } : {}),
      },
      include: {
        venue: true,
        _count: { select: { registrations: { where: { status: EventRegistrationStatus.REGISTERED } }, attendances: true } },
      },
      orderBy: [{ startsAt: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async findPublished(organizationId: string, kind?: EventKind) {
    return this.prisma.event.findMany({
      where: {
        organizationId,
        status: EventStatus.PUBLISHED,
        startsAt: { gte: new Date() },
        ...(kind ? { kind } : {}),
      },
      include: {
        venue: true,
        _count: {
          select: {
            registrations: {
              where: { status: EventRegistrationStatus.REGISTERED },
            },
          },
        },
      },
      orderBy: { startsAt: 'asc' },
    });
  }


  async findPublicEvents() {
    return this.prisma.event.findMany({
      where: { organization: { code: 'KUHRSA' }, status: EventStatus.PUBLISHED, endsAt: { gte: new Date() } },
      select: {
        id: true, publicSlug: true, title: true, publicSummary: true, description: true,
        category: true, coverImageUrl: true, isFeatured: true, kind: true,
        startsAt: true, endsAt: true, venue: { select: { name: true, location: true } },
      },
      orderBy: [{ isFeatured: 'desc' }, { startsAt: 'asc' }],
    });
  }

  async findPublicEventArchive() {
    return this.prisma.event.findMany({
      where: { organization: { code: 'KUHRSA' }, status: EventStatus.COMPLETED, endsAt: { lt: new Date() } },
      select: {
        id: true, publicSlug: true, title: true, publicSummary: true, description: true,
        category: true, coverImageUrl: true, isFeatured: true, kind: true,
        startsAt: true, endsAt: true, venue: { select: { name: true, location: true } },
      },
      orderBy: [{ endsAt: 'desc' }],
    });
  }

  async findPublicEvent(slug: string) {
    const event = await this.prisma.event.findFirst({
      where: { organization: { code: 'KUHRSA' }, publicSlug: slug, status: { in: [EventStatus.PUBLISHED, EventStatus.COMPLETED] } },
      select: {
        id: true, publicSlug: true, title: true, publicSummary: true, description: true,
        category: true, coverImageUrl: true, kind: true, startsAt: true, endsAt: true,
        registrationOpensAt: true, registrationClosesAt: true,
        venue: { select: { name: true, location: true } },
      },
    });
    if (!event) throw new NotFoundException('Published event not found.');
    return event;
  }

  async findOne(organizationId: string, id: string) {
    const event = await this.prisma.event.findFirst({
      where: { id, organizationId },
      include: {
        venue: true,
        registrations: {
          where: { status: EventRegistrationStatus.REGISTERED },
          include: {
            member: {
              select: {
                id: true,
                memberNumber: true,
                user: { select: { firstName: true, lastName: true } },
              },
            },
            attendance: true,
          },
          orderBy: { registeredAt: 'asc' },
        },
        _count: { select: { registrations: true, attendances: true } },
      },
    });
    if (!event) throw new NotFoundException('Event or activity not found.');
    return event;
  }

  async create(organizationId: string, actorUserId: string, dto: CreateEventDto) {
    this.validateDates(dto);
    if (dto.venueId) await this.findVenue(organizationId, dto.venueId);
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);

    return this.prisma.$transaction(async (tx) => {
      const event = await tx.event.create({
        data: {
          organizationId,
          title: dto.title.trim(),
          description: dto.description?.trim() || null,
          publicSummary: dto.publicSummary?.trim() || null,
          category: dto.category?.trim() || null,
          coverImageUrl: dto.coverImageUrl?.trim() || null,
          isFeatured: dto.isFeatured ?? false,
          kind: dto.kind ?? EventKind.EVENT,
          startsAt,
          endsAt,
          registrationOpensAt: dto.registrationOpensAt ? new Date(dto.registrationOpensAt) : null,
          registrationClosesAt: dto.registrationClosesAt ? new Date(dto.registrationClosesAt) : null,
          venueId: dto.venueId ?? null,
          capacity: dto.capacity ?? null,
          createdBy: actorUserId,
        },
        include: { venue: true },
      });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'CREATE',
          entityType: event.kind === EventKind.ACTIVITY ? 'Activity' : 'Event',
          entityId: event.id,
          newValue: { title: event.title, kind: event.kind, status: event.status },
        },
      });
      return event;
    });
  }

  async update(organizationId: string, actorUserId: string, id: string, dto: UpdateEventDto) {
    this.validateDates(dto);
    const current = await this.findOne(organizationId, id);
    if (current.status === EventStatus.CANCELLED || current.status === EventStatus.COMPLETED) {
      throw new BadRequestException('Cancelled or completed events cannot be edited.');
    }
    if (dto.venueId) await this.findVenue(organizationId, dto.venueId);
    const startsAt = dto.startsAt ? new Date(dto.startsAt) : current.startsAt;
    const endsAt = dto.endsAt ? new Date(dto.endsAt) : current.endsAt;
    if (endsAt <= startsAt) throw new BadRequestException('Event end must be after its start.');
    const registrationOpensAt = dto.registrationOpensAt !== undefined
      ? (dto.registrationOpensAt ? new Date(dto.registrationOpensAt) : null)
      : current.registrationOpensAt;
    const registrationClosesAt = dto.registrationClosesAt !== undefined
      ? (dto.registrationClosesAt ? new Date(dto.registrationClosesAt) : null)
      : current.registrationClosesAt;
    if (registrationOpensAt && registrationOpensAt >= startsAt) {
      throw new BadRequestException('Registration must open before the event starts.');
    }
    if (registrationOpensAt && registrationClosesAt && registrationClosesAt <= registrationOpensAt) {
      throw new BadRequestException('Registration closing must be after opening.');
    }
    if (registrationClosesAt && registrationClosesAt > startsAt) {
      throw new BadRequestException('Registration must close no later than the event start.');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.event.update({
        where: { id },
        data: {
          ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
          ...(dto.description !== undefined ? { description: dto.description.trim() || null } : {}),
          ...(dto.publicSummary !== undefined ? { publicSummary: dto.publicSummary?.trim() || null } : {}),
          ...(dto.category !== undefined ? { category: dto.category?.trim() || null } : {}),
          ...(dto.coverImageUrl !== undefined ? { coverImageUrl: dto.coverImageUrl?.trim() || null } : {}),
          ...(dto.isFeatured !== undefined ? { isFeatured: dto.isFeatured } : {}),
          ...(dto.startsAt ? { startsAt } : {}),
          ...(dto.endsAt ? { endsAt } : {}),
          ...(dto.registrationOpensAt !== undefined ? { registrationOpensAt: dto.registrationOpensAt ? new Date(dto.registrationOpensAt) : null } : {}),
          ...(dto.registrationClosesAt !== undefined ? { registrationClosesAt: dto.registrationClosesAt ? new Date(dto.registrationClosesAt) : null } : {}),
          ...(dto.venueId !== undefined ? { venueId: dto.venueId || null } : {}),
          ...(dto.capacity !== undefined ? { capacity: dto.capacity } : {}),
          updatedBy: actorUserId,
        },
        include: { venue: true },
      });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'UPDATE',
          entityType: updated.kind === EventKind.ACTIVITY ? 'Activity' : 'Event',
          entityId: id,
          oldValue: { title: current.title, startsAt: current.startsAt.toISOString(), endsAt: current.endsAt.toISOString() },
          newValue: { title: updated.title, startsAt: updated.startsAt.toISOString(), endsAt: updated.endsAt.toISOString() },
        },
      });
      return updated;
    });
    await this.notifyRegisteredMembers(organizationId, id, 'updated:' + updated.updatedAt.toISOString(),
      'Event details updated', 'The details for ' + updated.title + ' have been updated. Please review KUHRSA for the latest information.');
    return updated;
  }

  async publish(organizationId: string, actorUserId: string, id: string) {
    const event = await this.findOne(organizationId, id);
    if (event.status !== EventStatus.DRAFT) {
      throw new BadRequestException('Only draft events can be published.');
    }
    if (event.endsAt <= new Date()) throw new BadRequestException('Past events cannot be published.');
    const baseSlug = (event.title.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'event').slice(0, 90);
    const publicSlug = baseSlug + '-' + event.id.slice(0, 8);
    const updated = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.event.update({
        where: { id },
        data: { status: EventStatus.PUBLISHED, publishedAt: new Date(), publicSlug, updatedBy: actorUserId },
      });
      await tx.auditLog.create({
        data: {
          organizationId, actorUserId, action: 'UPDATE',
          entityType: event.kind === EventKind.ACTIVITY ? 'Activity' : 'Event',
          entityId: id, oldValue: { status: event.status }, newValue: { status: EventStatus.PUBLISHED },
        },
      });
      return updated;
    });
    await this.notifyRegisteredMembers(organizationId, id, 'published:' + (updated.publishedAt?.toISOString() || updated.updatedAt.toISOString()),
      'Event published', updated.title + ' has been published. You can review the event details in KUHRSA.');
    return updated;
  }

  async cancel(organizationId: string, actorUserId: string, id: string) {
    const event = await this.findOne(organizationId, id);
    if (event.status === EventStatus.CANCELLED) return event;
    if (event.status === EventStatus.COMPLETED) throw new BadRequestException('Completed events cannot be cancelled.');
    const updated = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.event.update({
        where: { id },
        data: { status: EventStatus.CANCELLED, cancelledAt: new Date(), updatedBy: actorUserId },
      });
      await tx.auditLog.create({
        data: {
          organizationId, actorUserId, action: 'UPDATE',
          entityType: event.kind === EventKind.ACTIVITY ? 'Activity' : 'Event',
          entityId: id, oldValue: { status: event.status }, newValue: { status: EventStatus.CANCELLED },
          reason: 'Cancelled through event management.',
        },
      });
      return updated;
    });
    await this.notifyRegisteredMembers(organizationId, id, 'cancelled:' + (updated.cancelledAt?.toISOString() || updated.updatedAt.toISOString()),
      'Event cancelled', updated.title + ' has been cancelled. Please check KUHRSA for further information.');
    return updated;
  }


  async addParticipant(organizationId: string, actorUserId: string, eventId: string, dto: ManageEventParticipantDto) {
    const registration = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "Event" WHERE "id" = ${eventId} AND "organizationId" = ${organizationId} FOR UPDATE`;
      const event = await tx.event.findFirst({ where: { id: eventId, organizationId } });
      if (!event) throw new NotFoundException('Event or activity not found.');
      if (event.status !== EventStatus.PUBLISHED) throw new BadRequestException('Participants can only be added to published events.');
      const now = new Date();
      if (event.registrationOpensAt && now < event.registrationOpensAt) throw new BadRequestException('Registration has not opened yet.');
      if (event.registrationClosesAt && now > event.registrationClosesAt) throw new BadRequestException('Registration is closed.');
      if (now > event.startsAt) throw new BadRequestException('Registration is closed because the event has started.');
      const member = await tx.member.findFirst({ where: { organizationId, memberNumber: dto.memberNumber.trim(), status: 'ACTIVE' } });
      if (!member) throw new NotFoundException('An active member with that member number was not found.');
      const active = await tx.eventRegistration.findFirst({ where: { organizationId, eventId, memberId: member.id, status: EventRegistrationStatus.REGISTERED } });
      if (active) throw new ConflictException('This member is already registered for the event.');
      const count = await tx.eventRegistration.count({ where: { organizationId, eventId, status: EventRegistrationStatus.REGISTERED } });
      if (event.capacity !== null && count >= event.capacity) throw new ConflictException('This event has reached its registration capacity.');
      const created = await tx.eventRegistration.create({ data: { organizationId, eventId, memberId: member.id }, include: { event: true } });
      await tx.auditLog.create({ data: { organizationId, actorUserId, action: 'CREATE', entityType: 'EventRegistration', entityId: created.id, newValue: { eventId, memberId: member.id, memberNumber: member.memberNumber, source: 'ADMINISTRATOR' } } });
      return created;
    }, { isolationLevel: 'Serializable' });
    await this.notifyMember(registration.memberId, organizationId, eventId, 'admin-registration:' + registration.id, 'Event registration confirmed', 'You have been registered for ' + registration.event.title + '.');
    return registration;
  }

  async removeParticipant(organizationId: string, actorUserId: string, eventId: string, memberId: string) {
    const cancelled = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "Event" WHERE "id" = ${eventId} AND "organizationId" = ${organizationId} FOR UPDATE`;
      const registration = await tx.eventRegistration.findFirst({ where: { organizationId, eventId, memberId, status: EventRegistrationStatus.REGISTERED } });
      if (!registration) throw new NotFoundException('Active event registration not found.');
      if (await tx.eventAttendance.findUnique({ where: { registrationId: registration.id } })) throw new BadRequestException('A checked-in participant cannot be removed from the event.');
      const updated = await tx.eventRegistration.update({ where: { id: registration.id }, data: { status: EventRegistrationStatus.CANCELLED, cancelledAt: new Date() }, include: { event: true } });
      await tx.auditLog.create({ data: { organizationId, actorUserId, action: 'UPDATE', entityType: 'EventRegistration', entityId: registration.id, oldValue: { status: EventRegistrationStatus.REGISTERED }, newValue: { status: EventRegistrationStatus.CANCELLED }, reason: 'Administrator cancelled participant registration.' } });
      return updated;
    }, { isolationLevel: 'Serializable' });
    await this.notifyMember(memberId, organizationId, eventId, 'admin-registration-cancelled:' + cancelled.id, 'Event registration cancelled', 'Your registration for ' + cancelled.event.title + ' was cancelled by the KUHRSA organizing team.');
    return cancelled;
  }

  async register(organizationId: string, memberId: string, eventId: string) {
    const registration = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "Event" WHERE "id" = ${eventId} AND "organizationId" = ${organizationId} FOR UPDATE`;
      const event = await tx.event.findFirst({ where: { id: eventId, organizationId } });
      if (!event) throw new NotFoundException('Event or activity not found.');
      if (event.status !== EventStatus.PUBLISHED) throw new BadRequestException('This event is not open for registration.');
      const now = new Date();
      if (event.registrationOpensAt && now < event.registrationOpensAt) throw new BadRequestException('Registration has not opened yet.');
      if (event.registrationClosesAt && now > event.registrationClosesAt) throw new BadRequestException('Registration is closed.');
      if (now > event.startsAt) throw new BadRequestException('Registration is closed because the event has started.');

      const member = await tx.member.findFirst({ where: { id: memberId, organizationId } });
      if (!member || member.status !== 'ACTIVE') throw new BadRequestException('Only active members can register for events.');
      const activeRegistration = await tx.eventRegistration.findFirst({
        where: { organizationId, eventId, memberId, status: EventRegistrationStatus.REGISTERED },
      });
      if (activeRegistration) {
        throw new ConflictException('You are already registered for this event.');
      }
      const count = await tx.eventRegistration.count({
        where: { eventId, status: EventRegistrationStatus.REGISTERED },
      });
      if (event.capacity !== null && count >= event.capacity) throw new ConflictException('This event has reached its registration capacity.');

      // A re-registration is a new attempt; never reactivate or overwrite a cancelled record.
      return tx.eventRegistration.create({
        data: { organizationId, eventId, memberId },
        include: { event: true },
      });
    }, { isolationLevel: 'Serializable' });
    await this.notifyMember(memberId, organizationId, eventId, 'registration:' + registration.id,
      'Event registration confirmed', 'Your registration for ' + registration.event.title + ' is confirmed. The event starts ' + registration.event.startsAt.toISOString() + '.');
    return registration;
  }

  async cancelRegistration(
    organizationId: string,
    actorUserId: string,
    memberId: string,
    eventId: string,
  ) {
    const cancelled = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "Event" WHERE "id" = ${eventId} AND "organizationId" = ${organizationId} FOR UPDATE`;
      const registration = await tx.eventRegistration.findFirst({
        where: { organizationId, eventId, memberId, status: EventRegistrationStatus.REGISTERED },
      });
      if (!registration) throw new NotFoundException('Active event registration not found.');
      if (await tx.eventAttendance.findUnique({
        where: { registrationId: registration.id },
      })) throw new BadRequestException('A checked-in registration cannot be cancelled.');

      const cancelled = await tx.eventRegistration.update({
        where: { id: registration.id },
        data: { status: EventRegistrationStatus.CANCELLED, cancelledAt: new Date() },
        include: { event: true },
      });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'UPDATE',
          entityType: 'EventRegistration',
          entityId: registration.id,
          oldValue: { status: EventRegistrationStatus.REGISTERED },
          newValue: { status: EventRegistrationStatus.CANCELLED },
          reason: 'Member cancelled their event registration.',
        },
      });
      return cancelled;
    });
    await this.notifyMember(memberId, organizationId, eventId, 'registration-cancelled:' + cancelled.id,
      'Event registration cancelled', 'Your registration for ' + cancelled.event.title + ' has been cancelled.');
    return cancelled;
  }

  async findMyRegistrations(organizationId: string, memberId: string) {
    return this.prisma.eventRegistration.findMany({
      // Keep cancelled registrations visible to the member; status changes must not hide the record.
      where: { organizationId, memberId },
      include: { event: { include: { venue: true } }, attendance: true },
      orderBy: [{ registeredAt: 'desc' }, { createdAt: 'desc' }],
    });
  }

  async checkIn(organizationId: string, actorUserId: string, eventId: string, dto: CheckInDto, method: AttendanceMethod = AttendanceMethod.MANUAL) {
    return this.prisma.$transaction(async (tx) => {
      // Serialize check-ins for the same event before validating and writing attendance.
      await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "Event" WHERE "id" = ${eventId} AND "organizationId" = ${organizationId} FOR UPDATE`;
      const event = await tx.event.findFirst({ where: { id: eventId, organizationId } });
      if (!event) throw new NotFoundException('Event or activity not found.');
      if (event.status === EventStatus.CANCELLED) {
        throw new BadRequestException('Attendance cannot be recorded for a cancelled event.');
      }
      const registration = await tx.eventRegistration.findFirst({
        where: {
          organizationId,
          eventId,
          memberId: dto.memberId,
          status: EventRegistrationStatus.REGISTERED,
        },
      });
      if (!registration) {
        throw new BadRequestException('The member does not have an active registration for this event.');
      }
      const existing = await tx.eventAttendance.findUnique({
        where: { registrationId: registration.id },
      });
      if (existing) throw new ConflictException('Attendance has already been recorded.');

      const attendance = await tx.eventAttendance.create({
        data: {
          organizationId,
          eventId,
          memberId: dto.memberId,
          registrationId: registration.id,
          checkedInBy: actorUserId,
          method,
          notes: dto.notes?.trim() || null,
        },
        include: {
          member: {
            select: {
              id: true,
              memberNumber: true,
              user: { select: { firstName: true, lastName: true } },
            },
          },
        },
      });
      await tx.auditLog.create({
        data: {
          organizationId,
          actorUserId,
          action: 'OTHER',
          entityType: 'EventAttendance',
          entityId: attendance.id,
          newValue: { eventId, memberId: dto.memberId, method },
        },
      });
      return attendance;
    }, { isolationLevel: 'Serializable' });
  }

  private qrSecret() {
    const secret = process.env.EVENT_QR_SECRET?.trim();
    if (!secret || secret.length < 32) throw new BadRequestException('Event QR signing is not configured with a sufficiently strong secret.');
    return secret;
  }

  async issueQrToken(organizationId: string, memberId: string, eventId: string) {
    const registration = await this.prisma.eventRegistration.findFirst({
      where: { organizationId, eventId, memberId, status: EventRegistrationStatus.REGISTERED },
      include: { event: { select: { id: true, title: true, status: true, startsAt: true, endsAt: true } }, attendance: true },
    });
    if (!registration) throw new NotFoundException('Active event registration not found.');
    if (registration.event.status !== EventStatus.PUBLISHED) throw new BadRequestException('QR credentials are available only for published events.');
    if (registration.attendance) throw new ConflictException('Attendance has already been recorded.');
    const expiresAt = Date.now() + 2 * 60 * 1000;
    const payload = Buffer.from(JSON.stringify({ registrationId: registration.id, eventId, memberId, organizationId, exp: expiresAt })).toString('base64url');
    const signature = createHmac('sha256', this.qrSecret()).update(payload).digest('base64url');
    return { token: payload + '.' + signature, expiresAt: new Date(expiresAt).toISOString(), eventTitle: registration.event.title };
  }

  async checkInWithQr(organizationId: string, actorUserId: string, eventId: string, dto: QrCheckInDto) {
    const [payload, signature] = dto.token.split('.');
    if (!payload || !signature || dto.token.split('.').length !== 2) throw new BadRequestException('Invalid event QR credential.');
    const expected = createHmac('sha256', this.qrSecret()).update(payload).digest();
    let received: Buffer;
    try { received = Buffer.from(signature, 'base64url'); } catch { throw new BadRequestException('Invalid event QR credential.'); }
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) throw new BadRequestException('Invalid event QR credential signature.');
    let claims: { registrationId: string; eventId: string; memberId: string; organizationId: string; exp: number };
    try { claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); } catch { throw new BadRequestException('Invalid event QR credential payload.'); }
    if (claims.organizationId !== organizationId || claims.eventId !== eventId || !claims.registrationId || !claims.memberId) throw new BadRequestException('This QR credential does not belong to the selected event.');
    if (!Number.isFinite(claims.exp) || claims.exp < Date.now()) throw new BadRequestException('This event QR credential has expired. Ask the member to refresh it.');
    const registration = await this.prisma.eventRegistration.findFirst({ where: { id: claims.registrationId, organizationId, eventId, memberId: claims.memberId, status: EventRegistrationStatus.REGISTERED } });
    if (!registration) throw new BadRequestException('The QR credential no longer matches an active registration.');
    return this.checkIn(organizationId, actorUserId, eventId, { memberId: claims.memberId, notes: 'Verified event QR credential.' }, AttendanceMethod.QR);
  }

  async findAttendance(organizationId: string, eventId: string) {
    await this.findOne(organizationId, eventId);
    return this.prisma.eventAttendance.findMany({
      where: { organizationId, eventId },
      include: {
        member: { select: { id: true, memberNumber: true, user: { select: { firstName: true, lastName: true } } } },
      },
      orderBy: { checkedInAt: 'desc' },
    });
  }

  async findVenues(organizationId: string) {
    return this.prisma.eventVenue.findMany({
      where: { organizationId },
      orderBy: { name: 'asc' },
    });
  }

  async createVenue(organizationId: string, actorUserId: string, dto: CreateVenueDto) {
    return this.prisma.$transaction(async (tx) => {
      const venue = await tx.eventVenue.create({ data: { organizationId, name: dto.name.trim(), location: dto.location?.trim() || null, capacity: dto.capacity ?? null, notes: dto.notes?.trim() || null } });
      await tx.auditLog.create({ data: { organizationId, actorUserId, action: 'CREATE', entityType: 'EventVenue', entityId: venue.id, newValue: { name: venue.name, location: venue.location, capacity: venue.capacity } } });
      return venue;
    });
  }

  async complete(organizationId: string, actorUserId: string, eventId: string) {
    const event = await this.findOne(organizationId, eventId);
    if (event.status !== EventStatus.PUBLISHED) throw new BadRequestException('Only published events can be completed.');
    if (event.endsAt > new Date()) throw new BadRequestException('An event cannot be completed before its scheduled end.');
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.event.update({ where: { id: eventId }, data: { status: EventStatus.COMPLETED, updatedBy: actorUserId } });
      await tx.auditLog.create({ data: { organizationId, actorUserId, action: 'UPDATE', entityType: event.kind === EventKind.ACTIVITY ? 'Activity' : 'Event', entityId: eventId, oldValue: { status: event.status }, newValue: { status: EventStatus.COMPLETED } } });
      return updated;
    });
  }

  private async assertEvent(organizationId: string, eventId: string) {
    const event = await this.prisma.event.findFirst({ where: { id: eventId, organizationId }, select: { id: true } });
    if (!event) throw new NotFoundException('Event or activity not found.');
  }

  async listTasks(organizationId: string, eventId: string) {
    await this.assertEvent(organizationId, eventId);
    return this.prisma.eventTask.findMany({ where: { organizationId, eventId }, orderBy: [{ dueAt: 'asc' }, { createdAt: 'desc' }] });
  }

  async createTask(organizationId: string, actorUserId: string, eventId: string, dto: CreateEventTaskDto) {
    await this.assertEvent(organizationId, eventId);
    return this.prisma.$transaction(async (tx) => {
      const task = await tx.eventTask.create({ data: { organizationId, eventId, title: dto.title.trim(), description: dto.description?.trim() || null, assignedTo: dto.assignedTo?.trim() || null, dueAt: dto.dueAt ? new Date(dto.dueAt) : null, createdBy: actorUserId } });
      await tx.auditLog.create({ data: { organizationId, actorUserId, action: 'CREATE', entityType: 'EventTask', entityId: task.id, newValue: { eventId, title: task.title, status: task.status } } });
      return task;
    });
  }

  async updateTask(organizationId: string, actorUserId: string, eventId: string, taskId: string, dto: UpdateEventTaskDto) {
    const current = await this.prisma.eventTask.findFirst({ where: { id: taskId, eventId, organizationId } });
    if (!current) throw new NotFoundException('Event task not found.');
    const updated = await this.prisma.$transaction(async (tx) => {
      const task = await tx.eventTask.update({ where: { id: taskId }, data: { ...(dto.title !== undefined ? { title: dto.title.trim() } : {}), ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}), ...(dto.assignedTo !== undefined ? { assignedTo: dto.assignedTo?.trim() || null } : {}), ...(dto.dueAt !== undefined ? { dueAt: dto.dueAt ? new Date(dto.dueAt) : null } : {}), ...(dto.status !== undefined ? { status: dto.status, completedAt: dto.status === 'COMPLETED' ? new Date() : null } : {}) } });
      await tx.auditLog.create({ data: { organizationId, actorUserId, action: 'UPDATE', entityType: 'EventTask', entityId: taskId, oldValue: { status: current.status, title: current.title }, newValue: { status: task.status, title: task.title } } });
      return task;
    });
    return updated;
  }

  async deleteTask(organizationId: string, actorUserId: string, eventId: string, taskId: string) {
    const task = await this.prisma.eventTask.findFirst({ where: { id: taskId, eventId, organizationId } });
    if (!task) throw new NotFoundException('Event task not found.');
    await this.prisma.$transaction(async (tx) => {
      await tx.eventTask.delete({ where: { id: taskId } });
      await tx.auditLog.create({ data: { organizationId, actorUserId, action: 'DELETE', entityType: 'EventTask', entityId: taskId, oldValue: { title: task.title, status: task.status } } });
    });
    return { deleted: true };
  }

  async listLogistics(organizationId: string, eventId: string) {
    await this.assertEvent(organizationId, eventId);
    return this.prisma.eventLogisticsItem.findMany({ where: { organizationId, eventId }, orderBy: [{ category: 'asc' }, { createdAt: 'desc' }] });
  }

  async createLogistics(organizationId: string, actorUserId: string, eventId: string, dto: CreateEventLogisticsDto) {
    await this.assertEvent(organizationId, eventId);
    return this.prisma.$transaction(async (tx) => {
      const item = await tx.eventLogisticsItem.create({ data: { organizationId, eventId, category: dto.category.trim(), title: dto.title.trim(), description: dto.description?.trim() || null, quantity: dto.quantity ?? null, owner: dto.owner?.trim() || null, status: dto.status?.trim() || 'PENDING', notes: dto.notes?.trim() || null } });
      await tx.auditLog.create({ data: { organizationId, actorUserId, action: 'CREATE', entityType: 'EventLogisticsItem', entityId: item.id, newValue: { eventId, category: item.category, title: item.title, status: item.status } } });
      return item;
    });
  }

  async updateLogistics(organizationId: string, actorUserId: string, eventId: string, itemId: string, dto: UpdateEventLogisticsDto) {
    const current = await this.prisma.eventLogisticsItem.findFirst({ where: { id: itemId, eventId, organizationId } });
    if (!current) throw new NotFoundException('Event logistics item not found.');
    return this.prisma.$transaction(async (tx) => {
      const item = await tx.eventLogisticsItem.update({ where: { id: itemId }, data: { ...(dto.category !== undefined ? { category: dto.category.trim() } : {}), ...(dto.title !== undefined ? { title: dto.title.trim() } : {}), ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}), ...(dto.quantity !== undefined ? { quantity: dto.quantity } : {}), ...(dto.owner !== undefined ? { owner: dto.owner?.trim() || null } : {}), ...(dto.status !== undefined ? { status: dto.status.trim() } : {}), ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}) } });
      await tx.auditLog.create({ data: { organizationId, actorUserId, action: 'UPDATE', entityType: 'EventLogisticsItem', entityId: itemId, oldValue: { title: current.title, status: current.status }, newValue: { title: item.title, status: item.status } } });
      return item;
    });
  }

  async deleteLogistics(organizationId: string, actorUserId: string, eventId: string, itemId: string) {
    const item = await this.prisma.eventLogisticsItem.findFirst({ where: { id: itemId, eventId, organizationId } });
    if (!item) throw new NotFoundException('Event logistics item not found.');
    await this.prisma.$transaction(async (tx) => {
      await tx.eventLogisticsItem.delete({ where: { id: itemId } });
      await tx.auditLog.create({ data: { organizationId, actorUserId, action: 'DELETE', entityType: 'EventLogisticsItem', entityId: itemId, oldValue: { title: item.title, category: item.category, status: item.status } } });
    });
    return { deleted: true };
  }

  async listDocuments(organizationId: string, eventId: string, visibility: EventDocumentVisibility = EventDocumentVisibility.INTERNAL) {
    await this.assertEvent(organizationId, eventId);
    // The legacy generic view permission is intentionally limited to INTERNAL.
    // Participant/public visibility is exposed only through separately permissioned routes.
    return this.prisma.eventDocument.findMany({ where: { organizationId, eventId, visibility }, select: { id: true, eventId: true, name: true, description: true, storageProvider: true, mimeType: true, sizeBytes: true, visibility: true, uploadedBy: true, createdAt: true }, orderBy: { createdAt: 'desc' } });
  }

  private documentScannerConfig() {
    const endpoint = process.env.EVENT_DOCUMENT_SCANNER_URL?.trim().replace(/\/+$/, '');
    const apiKey = process.env.EVENT_DOCUMENT_SCANNER_API_KEY?.trim();
    if (!endpoint || !apiKey) {
      throw new ServiceUnavailableException('Event document scanning is not configured. Uploads and downloads remain unavailable.');
    }
    let parsed: URL;
    try {
      parsed = new URL(endpoint);
    } catch {
      throw new ServiceUnavailableException('The event document scanner URL is invalid.');
    }
    if (parsed.protocol !== 'https:' && process.env.NODE_ENV === 'production') {
      throw new ServiceUnavailableException('The event document scanner must use HTTPS in production.');
    }
    return { endpoint: endpoint + '/scan', apiKey };
  }

  private async deleteStoredDocument(storageKey: string) {
    const signed = this.presignR2('DELETE', storageKey, 60);
    const response = await fetch(signed.url, { method: 'DELETE' });
    if (!response.ok && response.status !== 404) {
      throw new Error('Private R2 object cleanup failed with status ' + response.status);
    }
  }

  private async scanDocument(storageKey: string, fileName: string, expectedSize: number, mimeType: string) {
    const scanner = this.documentScannerConfig();
    let download: Response;
    try {
      download = await fetch(this.presignR2('GET', storageKey, 120).url, { method: 'GET', signal: AbortSignal.timeout(30_000) });
    } catch {
      throw new ServiceUnavailableException('The private document could not be retrieved for malware scanning.');
    }
    if (!download.ok) throw new ServiceUnavailableException('The private document could not be retrieved for malware scanning.');
    const remoteSize = Number(download.headers.get('content-length'));
    if (remoteSize !== expectedSize || remoteSize > 20 * 1024 * 1024) {
      throw new BadRequestException('The private document size does not match its registered metadata.');
    }
    const bytes = Buffer.from(await download.arrayBuffer());
    if (bytes.length !== expectedSize || bytes.length > 20 * 1024 * 1024) {
      throw new BadRequestException('The uploaded document size does not match its declared size.');
    }
    let result: Response;
    try {
      result = await fetch(scanner.endpoint, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + scanner.apiKey,
          'Content-Type': 'application/octet-stream',
          'X-Filename': encodeURIComponent(fileName.slice(0, 180)),
          'X-Expected-Content-Type': mimeType,
        },
        body: new Uint8Array(bytes),
        signal: AbortSignal.timeout(90_000),
      });
    } catch {
      throw new ServiceUnavailableException('The malware scanner is unavailable or timed out.');
    }
    if (!result.ok) {
      throw new ServiceUnavailableException('The malware scanner is unavailable or could not complete the scan.');
    }
    const verdict = await result.json() as { status?: string; signature?: string };
    if (verdict.status === 'infected') {
      throw new BadRequestException('The uploaded document was rejected because malware was detected.');
    }
    if (verdict.status !== 'clean') {
      throw new ServiceUnavailableException('The malware scanner returned an invalid or inconclusive result.');
    }
    return bytes;
  }

  async listParticipantDocuments(organizationId: string, eventId: string, memberId: string) {
    const registration = await this.prisma.eventRegistration.findFirst({
      where: { organizationId, eventId, memberId, status: EventRegistrationStatus.REGISTERED },
      select: { id: true },
    });
    if (!registration) throw new NotFoundException('An active event registration is required to view participant documents.');
    return this.listDocuments(organizationId, eventId, EventDocumentVisibility.PARTICIPANTS);
  }

  async getParticipantDocumentDownloadUrl(organizationId: string, eventId: string, memberId: string, documentId: string) {
    const registration = await this.prisma.eventRegistration.findFirst({
      where: { organizationId, eventId, memberId, status: EventRegistrationStatus.REGISTERED },
      select: { id: true },
    });
    if (!registration) throw new NotFoundException('An active event registration is required to download participant documents.');
    return this.getDocumentDownloadUrl(organizationId, eventId, documentId, EventDocumentVisibility.PARTICIPANTS);
  }

  async getPublicDocumentDownloadUrl(publicSlug: string, documentId: string) {
    const event = await this.prisma.event.findFirst({
      where: { organization: { code: 'KUHRSA' }, publicSlug, status: { in: [EventStatus.PUBLISHED, EventStatus.COMPLETED] } },
      select: { id: true, organizationId: true },
    });
    if (!event) throw new NotFoundException('Published event not found.');
    return this.getDocumentDownloadUrl(event.organizationId, event.id, documentId, EventDocumentVisibility.PUBLIC);
  }

  async listPublicDocuments(publicSlug: string) {
    const event = await this.prisma.event.findFirst({
      where: { organization: { code: 'KUHRSA' }, publicSlug, status: { in: [EventStatus.PUBLISHED, EventStatus.COMPLETED] } },
      select: { id: true, organizationId: true },
    });
    if (!event) throw new NotFoundException('Published event not found.');
    return this.prisma.eventDocument.findMany({
      where: { organizationId: event.organizationId, eventId: event.id, visibility: EventDocumentVisibility.PUBLIC },
      select: { id: true, eventId: true, name: true, description: true, mimeType: true, sizeBytes: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  private r2Config() {
    const accountId = process.env.R2_ACCOUNT_ID?.trim();
    const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
    const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
    const bucket = process.env.R2_BUCKET_NAME?.trim();
    if (!accountId || !accessKeyId || !secretAccessKey || !bucket) throw new BadRequestException('Event document storage is not configured.');
    return { accountId, accessKeyId, secretAccessKey, bucket };
  }

  private awsEncode(value: string) {
    return encodeURIComponent(value).replace(/[!'()*]/g, (character) => '%' + character.charCodeAt(0).toString(16).toUpperCase());
  }

  private presignR2(method: 'GET' | 'PUT' | 'DELETE' | 'HEAD', key: string, expiresSeconds: number) {
    const config = this.r2Config();
    const host = config.accountId + '.r2.cloudflarestorage.com';
    const path = '/' + this.awsEncode(config.bucket) + '/' + key.split('/').map((part) => this.awsEncode(part)).join('/');
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const scope = dateStamp + '/auto/s3/aws4_request';
    const params: Record<string, string> = {
      'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
      'X-Amz-Credential': config.accessKeyId + '/' + scope,
      'X-Amz-Date': amzDate,
      'X-Amz-Expires': String(expiresSeconds),
      'X-Amz-SignedHeaders': 'host',
    };
    const canonicalQuery = Object.entries(params).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => this.awsEncode(k) + '=' + this.awsEncode(v)).join('&');
    const canonicalRequest = method + '\n' + path + '\n' + canonicalQuery + '\nhost:' + host + '\n\nhost\nUNSIGNED-PAYLOAD';
    const hash = createHash('sha256').update(canonicalRequest).digest('hex');
    const stringToSign = 'AWS4-HMAC-SHA256\n' + amzDate + '\n' + scope + '\n' + hash;
    const hmac = (key: Buffer | string, value: string) => createHmac('sha256', key).update(value).digest();
    const kDate = hmac('AWS4' + config.secretAccessKey, dateStamp);
    const kRegion = hmac(kDate, 'auto');
    const kService = hmac(kRegion, 's3');
    const kSigning = hmac(kService, 'aws4_request');
    const signature = createHmac('sha256', kSigning).update(stringToSign).digest('hex');
    return { url: 'https://' + host + path + '?' + canonicalQuery + '&X-Amz-Signature=' + signature, bucket: config.bucket };
  }

  async createDocumentUploadUrl(organizationId: string, eventId: string, dto: CreateEventDocumentUploadDto) {
    this.documentScannerConfig();
    await this.assertEvent(organizationId, eventId);
    const allowedTypes = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.openxmlformats-officedocument.presentationml.presentation']);
    if (!allowedTypes.has(dto.contentType)) throw new BadRequestException('Unsupported event document file type.');
    if (dto.sizeBytes > 20 * 1024 * 1024) throw new BadRequestException('Event documents cannot exceed 20 MB.');
    const safeName = dto.fileName.normalize('NFKD').replace(/[^a-zA-Z0-9._-]+/g, '-').slice(-120);
    const key = 'quarantine/' + organizationId + '/' + eventId + '/' + randomUUID() + '-' + safeName;
    const signed = this.presignR2('PUT', key, 600);
    return { uploadUrl: signed.url, storageKey: key, storageProvider: 'R2', expiresInSeconds: 600, requiredHeaders: { 'Content-Type': dto.contentType } };
  }

  async getDocumentDownloadUrl(organizationId: string, eventId: string, documentId: string, allowedVisibility: 'INTERNAL' | 'PARTICIPANTS' | 'PUBLIC' = 'INTERNAL') {
    this.documentScannerConfig();
    const document = await this.prisma.eventDocument.findFirst({ where: { id: documentId, organizationId, eventId, visibility: allowedVisibility } });
    if (!document) throw new NotFoundException('Event document not found.');
    // Re-scan at access time as well. This protects legacy records created before
    // the quarantine workflow and prevents serving objects if their stored bytes
    // were changed outside the application.
    await this.scanDocument(document.storageKey, document.name, document.sizeBytes, document.mimeType);
    const signed = this.presignR2('GET', document.storageKey, 300);
    return { downloadUrl: signed.url, expiresInSeconds: 300, fileName: document.name, contentType: document.mimeType };
  }

  async registerDocument(organizationId: string, actorUserId: string, eventId: string, dto: CreateEventDocumentDto) {
    this.documentScannerConfig();
    await this.assertEvent(organizationId, eventId);
    if (dto.storageProvider !== 'R2') throw new BadRequestException('Only the configured private R2 storage provider is supported.');
    const quarantinePrefix = 'quarantine/' + organizationId + '/' + eventId + '/';
    if (!dto.storageKey.startsWith(quarantinePrefix)) throw new BadRequestException('Document uploads must use the event quarantine storage path.');
    if (dto.sizeBytes > 20 * 1024 * 1024) throw new BadRequestException('Event documents cannot exceed 20 MB.');
    const headUrl = this.presignR2('HEAD', dto.storageKey, 60).url;
    const objectResponse = await fetch(headUrl, { method: 'HEAD' });
    if (!objectResponse.ok) throw new BadRequestException('The uploaded document could not be verified in private quarantine storage.');
    const storedSize = Number(objectResponse.headers.get('content-length'));
    const storedType = objectResponse.headers.get('content-type')?.split(';')[0];
    const allowedTypes = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.openxmlformats-officedocument.presentationml.presentation']);
    if (!allowedTypes.has(dto.mimeType) || storedSize !== dto.sizeBytes || storedType !== dto.mimeType) {
      try { await this.deleteStoredDocument(dto.storageKey); } catch (cleanupError) {
        this.logger.warn('Quarantine cleanup is pending for invalid event document ' + dto.storageKey + ': ' + (cleanupError instanceof Error ? cleanupError.message : 'Unknown error'));
      }
      throw new BadRequestException('Uploaded document type or metadata does not match the allowed file policy and stored object.');
    }

    let bytes: Buffer;
    try {
      bytes = await this.scanDocument(dto.storageKey, dto.name, dto.sizeBytes, dto.mimeType);
    } catch (error) {
      try { await this.deleteStoredDocument(dto.storageKey); } catch (cleanupError) {
        this.logger.error('Could not remove rejected or unscanned quarantine object ' + dto.storageKey + ': ' + (cleanupError instanceof Error ? cleanupError.message : 'Unknown error'));
      }
      throw error;
    }

    const safeName = dto.name.normalize('NFKD').replace(/[^a-zA-Z0-9._-]+/g, '-').slice(-120);
    const approvedKey = 'documents/' + organizationId + '/' + eventId + '/' + randomUUID() + '-' + safeName;
    const approvedUpload = await fetch(this.presignR2('PUT', approvedKey, 120).url, {
      method: 'PUT',
      headers: { 'Content-Type': dto.mimeType },
      body: new Uint8Array(bytes),
    });
    if (!approvedUpload.ok) {
      try { await this.deleteStoredDocument(dto.storageKey); } catch { /* private quarantine cleanup is retried operationally */ }
      throw new ServiceUnavailableException('The clean document could not be promoted to approved private storage.');
    }
    try {
      const document = await this.prisma.$transaction(async (tx) => {
        const created = await tx.eventDocument.create({ data: { organizationId, eventId, name: dto.name.trim(), description: dto.description?.trim() || null, storageKey: approvedKey, storageProvider: dto.storageProvider, mimeType: dto.mimeType, sizeBytes: dto.sizeBytes, visibility: dto.visibility, uploadedBy: actorUserId }, select: { id: true, eventId: true, name: true, description: true, storageProvider: true, mimeType: true, sizeBytes: true, visibility: true, uploadedBy: true, createdAt: true } });
        await tx.auditLog.create({ data: { organizationId, actorUserId, action: 'CREATE', entityType: 'EventDocument', entityId: created.id, newValue: { eventId, name: created.name, mimeType: created.mimeType, sizeBytes: created.sizeBytes, visibility: created.visibility, malwareScan: 'CLEAN' } } });
        return created;
      });
      try { await this.deleteStoredDocument(dto.storageKey); } catch (cleanupError) {
        this.logger.warn('Clean document was promoted but quarantine cleanup is pending for ' + dto.storageKey + ': ' + (cleanupError instanceof Error ? cleanupError.message : 'Unknown error'));
      }
      return document;
    } catch (error) {
      try { await this.deleteStoredDocument(approvedKey); } catch (cleanupError) {
        this.logger.error('Could not remove unregistered approved object ' + approvedKey + ': ' + (cleanupError instanceof Error ? cleanupError.message : 'Unknown error'));
      }
      throw error;
    }
  }


  async removeDocumentRecord(organizationId: string, actorUserId: string, eventId: string, documentId: string) {
    const document = await this.prisma.eventDocument.findFirst({ where: { id: documentId, organizationId, eventId } });
    if (!document) throw new NotFoundException('Event document not found.');
    // Commit the record removal and audit first. A DB/audit failure therefore
    // leaves the private object and its metadata intact. A later R2 failure can
    // only leave an unreferenced private object for storage cleanup, never a live
    // database record pointing at an object that was deleted prematurely.
    await this.prisma.$transaction(async (tx) => {
      await tx.eventDocument.delete({ where: { id: documentId } });
      await tx.auditLog.create({ data: { organizationId, actorUserId, action: 'DELETE', entityType: 'EventDocument', entityId: documentId, oldValue: { eventId, name: document.name, storageProvider: document.storageProvider } } });
    });
    const signed = this.presignR2('DELETE', document.storageKey, 60);
    const objectResponse = await fetch(signed.url, { method: 'DELETE' });
    if (!objectResponse.ok && objectResponse.status !== 404) {
      this.logger.warn('Event document record was removed but private R2 cleanup is pending for key ' + document.storageKey);
      return { deleted: true, storageCleanupPending: true };
    }
    return { deleted: true, storageCleanupPending: false };
  }

  async issueCertificate(organizationId: string, actorUserId: string, eventId: string, dto: IssueCertificateDto) {
    const event = await this.prisma.event.findFirst({ where: { id: eventId, organizationId }, select: { id: true, title: true, status: true } });
    if (!event) throw new NotFoundException('Event or activity not found.');
    if (event.status !== EventStatus.COMPLETED) throw new BadRequestException('Certificates can only be issued for completed events.');
    const attended = await this.prisma.eventAttendance.findFirst({ where: { organizationId, eventId, memberId: dto.memberId }, include: { member: { include: { user: { select: { firstName: true, lastName: true } } } } } });
    if (!attended) throw new BadRequestException('A certificate can only be issued to a verified attendee.');
    const recipientName = dto.recipientName?.trim() || [attended.member.user?.firstName, attended.member.user?.lastName].filter(Boolean).join(' ') || attended.member.memberNumber;
    return this.prisma.$transaction(async (tx) => {
      const certificate = await tx.eventCertificate.create({ data: { organizationId, eventId, memberId: dto.memberId, certificateCode: 'KUHRSA-' + randomUUID().toUpperCase(), recipientName, issuedBy: actorUserId } });
      await tx.auditLog.create({ data: { organizationId, actorUserId, action: 'CREATE', entityType: 'EventCertificate', entityId: certificate.id, newValue: { eventId, memberId: dto.memberId, certificateCode: certificate.certificateCode } } });
      return certificate;
    });
  }

  async listCertificates(organizationId: string, eventId: string) {
    await this.assertEvent(organizationId, eventId);
    return this.prisma.eventCertificate.findMany({ where: { organizationId, eventId }, select: { id: true, memberId: true, recipientName: true, certificateCode: true, issuedAt: true, revokedAt: true, revokedReason: true }, orderBy: { issuedAt: 'desc' } });
  }

  async revokeCertificate(organizationId: string, actorUserId: string, certificateId: string, reason: string) {
    const current = await this.prisma.eventCertificate.findFirst({ where: { id: certificateId, organizationId } });
    if (!current) throw new NotFoundException('Certificate not found.');
    if (current.revokedAt) return current;
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.eventCertificate.update({ where: { id: certificateId }, data: { revokedAt: new Date(), revokedReason: reason.trim() } });
      await tx.auditLog.create({ data: { organizationId, actorUserId, action: 'UPDATE', entityType: 'EventCertificate', entityId: certificateId, oldValue: { revokedAt: null }, newValue: { revokedAt: updated.revokedAt, revokedReason: updated.revokedReason } } });
      return updated;
    });
  }


  async findMyCertificates(organizationId: string, memberId: string) {
    return this.prisma.eventCertificate.findMany({
      where: { organizationId, memberId },
      select: {
        id: true, recipientName: true, certificateCode: true, issuedAt: true, revokedAt: true, revokedReason: true,
        event: { select: { title: true, kind: true, startsAt: true, endsAt: true } },
      },
      orderBy: { issuedAt: 'desc' },
    });
  }

  async verifyCertificate(code: string) {
    const certificate = await this.prisma.eventCertificate.findUnique({ where: { certificateCode: code }, include: { event: { select: { title: true, startsAt: true, endsAt: true } } } });
    if (!certificate) throw new NotFoundException('Certificate not found.');
    return { valid: !certificate.revokedAt, recipientName: certificate.recipientName, eventTitle: certificate.event.title, eventStartsAt: certificate.event.startsAt, issuedAt: certificate.issuedAt, certificateCode: certificate.certificateCode, revokedAt: certificate.revokedAt };
  }

  async eventReport(organizationId: string, eventId: string) {
    const event = await this.prisma.event.findFirst({ where: { id: eventId, organizationId }, include: { venue: true } });
    if (!event) throw new NotFoundException('Event or activity not found.');
    const [registrations, cancelledRegistrations, attendance, tasks, certificates] = await Promise.all([
      this.prisma.eventRegistration.count({ where: { organizationId, eventId, status: EventRegistrationStatus.REGISTERED } }),
      this.prisma.eventRegistration.count({ where: { organizationId, eventId, status: EventRegistrationStatus.CANCELLED } }),
      this.prisma.eventAttendance.count({ where: { organizationId, eventId } }),
      this.prisma.eventTask.groupBy({ by: ['status'], where: { organizationId, eventId }, _count: { _all: true } }),
      this.prisma.eventCertificate.count({ where: { organizationId, eventId, revokedAt: null } }),
    ]);
    return { event: { id: event.id, title: event.title, kind: event.kind, status: event.status, startsAt: event.startsAt, endsAt: event.endsAt, venue: event.venue?.name ?? null }, registrations, cancelledRegistrations, attendance, attendanceRate: registrations ? Math.round(attendance / registrations * 10000) / 100 : 0, tasksByStatus: tasks.map((item) => ({ status: item.status, count: item._count._all })), certificatesIssued: certificates };
  }

  async updateVenue(organizationId: string, actorUserId: string, venueId: string, dto: UpdateVenueDto) {
    const current = await this.prisma.eventVenue.findFirst({ where: { id: venueId, organizationId } });
    if (!current) throw new NotFoundException('Event venue not found.');
    const updated = await this.prisma.$transaction(async (tx) => {
      const venue = await tx.eventVenue.update({ where: { id: venueId }, data: { ...(dto.name !== undefined ? { name: dto.name.trim() } : {}), ...(dto.location !== undefined ? { location: dto.location?.trim() || null } : {}), ...(dto.capacity !== undefined ? { capacity: dto.capacity } : {}), ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}), } });
      await tx.auditLog.create({ data: { organizationId, actorUserId, action: 'UPDATE', entityType: 'EventVenue', entityId: venueId, oldValue: { name: current.name, isActive: current.isActive, capacity: current.capacity }, newValue: { name: venue.name, isActive: venue.isActive, capacity: venue.capacity } } });
      return venue;
    });
    return updated;
  }

  async deactivateVenue(organizationId: string, actorUserId: string, venueId: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw<Array<{ id: string }>>`SELECT "id" FROM "EventVenue" WHERE "id" = ${venueId} AND "organizationId" = ${organizationId} FOR UPDATE`;
      const venue = await tx.eventVenue.findFirst({ where: { id: venueId, organizationId, isActive: true } });
      if (!venue) throw new NotFoundException('Active event venue not found.');
      const upcoming = await tx.event.count({ where: { organizationId, venueId, status: EventStatus.PUBLISHED, endsAt: { gte: new Date() } } });
      if (upcoming > 0) throw new BadRequestException('Reassign or cancel upcoming published events before deactivating this venue.');
      const updated = await tx.eventVenue.update({ where: { id: venueId }, data: { isActive: false } });
      await tx.auditLog.create({ data: { organizationId, actorUserId, action: 'UPDATE', entityType: 'EventVenue', entityId: venueId, oldValue: { isActive: true }, newValue: { isActive: false }, reason: 'Venue deactivated by administrator.' } });
      return updated;
    }, { isolationLevel: 'Serializable' });
  }

  async reactivateVenue(organizationId: string, actorUserId: string, venueId: string) {
    const venue = await this.prisma.eventVenue.findFirst({ where: { id: venueId, organizationId } });
    if (!venue) throw new NotFoundException('Event venue not found.');
    if (venue.isActive) return venue;
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.eventVenue.update({ where: { id: venueId }, data: { isActive: true } });
      await tx.auditLog.create({ data: { organizationId, actorUserId, action: 'UPDATE', entityType: 'EventVenue', entityId: venueId, oldValue: { isActive: false }, newValue: { isActive: true }, reason: 'Venue reactivated by administrator.' } });
      return updated;
    });
  }

  private async findVenue(organizationId: string, venueId: string) {
    const venue = await this.prisma.eventVenue.findFirst({
      where: { id: venueId, organizationId, isActive: true },
    });
    if (!venue) throw new NotFoundException('Active venue not found.');
    return venue;
  }
}
