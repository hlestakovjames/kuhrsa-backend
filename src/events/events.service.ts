import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import {
  AttendanceMethod,
  EventKind,
  EventRegistrationStatus,
  EventStatus,
} from '../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CheckInDto, CreateEventDto, CreateVenueDto, UpdateEventDto } from './dto/event.dto';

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
    registrationOpensAt?: string;
    registrationClosesAt?: string;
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
        _count: { select: { registrations: true, attendances: true } },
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
    const registrationClosesAt = dto.registrationClosesAt !== undefined
      ? new Date(dto.registrationClosesAt)
      : current.registrationClosesAt;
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
    const baseSlug = (event.title.normalize('NFKD').toLowerCase().replace(/[\\u0300-\\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'event').slice(0, 90);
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

  async checkIn(organizationId: string, actorUserId: string, eventId: string, dto: CheckInDto) {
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
          method: AttendanceMethod.MANUAL,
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
          newValue: { eventId, memberId: dto.memberId, method: AttendanceMethod.MANUAL },
        },
      });
      return attendance;
    }, { isolationLevel: 'Serializable' });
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
      where: { organizationId, isActive: true },
      orderBy: { name: 'asc' },
    });
  }

  async createVenue(organizationId: string, dto: CreateVenueDto) {
    return this.prisma.eventVenue.create({
      data: {
        organizationId, name: dto.name.trim(), location: dto.location?.trim() || null,
        capacity: dto.capacity ?? null, notes: dto.notes?.trim() || null,
      },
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
