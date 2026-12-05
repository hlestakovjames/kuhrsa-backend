import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { EventsService } from './events.service';
import { PrismaService } from '../prisma/prisma.service';

describe('EventsService', () => {
  const prisma = {
    event: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
    },
    eventRegistration: {
      findMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  let service: EventsService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new EventsService(prisma as unknown as PrismaService);
  });


  it('fails closed when the private malware scanner is not configured', async () => {
    const previousUrl = process.env.EVENT_DOCUMENT_SCANNER_URL;
    const previousKey = process.env.EVENT_DOCUMENT_SCANNER_API_KEY;
    delete process.env.EVENT_DOCUMENT_SCANNER_URL;
    delete process.env.EVENT_DOCUMENT_SCANNER_API_KEY;
    try {
      await expect(service.createDocumentUploadUrl('org-123', 'event-123', {
        fileName: 'programme.pdf',
        contentType: 'application/pdf',
        sizeBytes: 1024,
      })).rejects.toBeInstanceOf(ServiceUnavailableException);
      expect(prisma.event.findFirst).not.toHaveBeenCalled();
    } finally {
      if (previousUrl === undefined) delete process.env.EVENT_DOCUMENT_SCANNER_URL;
      else process.env.EVENT_DOCUMENT_SCANNER_URL = previousUrl;
      if (previousKey === undefined) delete process.env.EVENT_DOCUMENT_SCANNER_API_KEY;
      else process.env.EVENT_DOCUMENT_SCANNER_API_KEY = previousKey;
    }
  });

  it('scopes event queries to the authenticated organization', async () => {
    prisma.event.findMany.mockResolvedValue([]);

    await service.findAll('org-123', {});

    expect(prisma.event.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ organizationId: 'org-123' }),
      }),
    );
  });

  it('rejects an event whose end is not after its start before opening a transaction', async () => {
    await expect(
      service.create('org-123', 'user-123', {
        title: 'Invalid event',
        startsAt: '2026-12-10T10:00:00.000Z',
        endsAt: '2026-12-10T10:00:00.000Z',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects a registration window that opens after the event begins', async () => {
    await expect(
      service.create('org-123', 'user-123', {
        title: 'Invalid registration window',
        startsAt: '2026-12-10T10:00:00.000Z',
        endsAt: '2026-12-10T11:00:00.000Z',
        registrationOpensAt: '2026-12-10T10:30:00.000Z',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
  it('returns active and cancelled registrations for the authenticated member only', async () => {
    prisma.eventRegistration.findMany.mockResolvedValue([
      { id: 'registration-active', status: 'REGISTERED' },
      { id: 'registration-cancelled', status: 'CANCELLED', cancelledAt: new Date('2026-12-01T10:00:00.000Z') },
    ]);

    const result = await service.findMyRegistrations('org-123', 'member-123');

    expect(prisma.eventRegistration.findMany).toHaveBeenCalledWith({
      where: { organizationId: 'org-123', memberId: 'member-123' },
      include: { event: { include: { venue: true } }, attendance: true },
      orderBy: [{ registeredAt: 'desc' }, { createdAt: 'desc' }],
    });
    expect(result).toHaveLength(2);
    expect(result[1].status).toBe('CANCELLED');
  });

  it('creates a new registration after cancellation instead of overwriting the cancelled attempt', async () => {
    const created = { id: 'registration-new', status: 'REGISTERED', event: { title: 'Annual Meeting', startsAt: new Date('2027-01-10T10:00:00.000Z') } };
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'event-1' }]),
      event: { findFirst: jest.fn().mockResolvedValue({
        id: 'event-1',
        title: 'Annual Meeting',
        status: 'PUBLISHED',
        startsAt: new Date('2027-01-10T10:00:00.000Z'),
        registrationOpensAt: null,
        registrationClosesAt: null,
        capacity: 20,
      }) },
      member: { findFirst: jest.fn().mockResolvedValue({ id: 'member-1', status: 'ACTIVE' }) },
      eventRegistration: {
        findFirst: jest.fn().mockResolvedValue(null),
        count: jest.fn().mockResolvedValue(1),
        create: jest.fn().mockResolvedValue(created),
        update: jest.fn(),
      },
    };
    prisma.$transaction.mockImplementation(async (callback: (client: typeof tx) => unknown) => callback(tx));
    const notifications = { notifyMemberEvent: jest.fn().mockResolvedValue({ status: 'SENT' }) };
    service = new EventsService(prisma as unknown as PrismaService, notifications as any);

    await expect(service.register('org-1', 'member-1', 'event-1')).resolves.toEqual(created);
    expect(notifications.notifyMemberEvent).toHaveBeenCalledWith(
      'member-1', 'org-1', 'event-1', 'registration:registration-new',
      'Event registration confirmed', expect.stringContaining('Annual Meeting'),
    );

    expect(tx.eventRegistration.findFirst).toHaveBeenCalledWith({
      where: {
        organizationId: 'org-1',
        eventId: 'event-1',
        memberId: 'member-1',
        status: 'REGISTERED',
      },
    });
    expect(tx.eventRegistration.create).toHaveBeenCalledWith({
      data: { organizationId: 'org-1', eventId: 'event-1', memberId: 'member-1' },
      include: { event: true },
    });
    expect(tx.eventRegistration.update).not.toHaveBeenCalled();
  });

  it('rejects a second active registration for the same member and event', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'event-1' }]),
      event: { findFirst: jest.fn().mockResolvedValue({
        id: 'event-1',
        status: 'PUBLISHED',
        startsAt: new Date('2027-01-10T10:00:00.000Z'),
        registrationOpensAt: null,
        registrationClosesAt: null,
        capacity: 20,
      }) },
      member: { findFirst: jest.fn().mockResolvedValue({ id: 'member-1', status: 'ACTIVE' }) },
      eventRegistration: {
        findFirst: jest.fn().mockResolvedValue({ id: 'registration-active', status: 'REGISTERED' }),
        count: jest.fn(),
        create: jest.fn(),
      },
    };
    prisma.$transaction.mockImplementation(async (callback: (client: typeof tx) => unknown) => callback(tx));

    await expect(service.register('org-1', 'member-1', 'event-1'))
      .rejects.toThrow('You are already registered for this event.');
    expect(tx.eventRegistration.create).not.toHaveBeenCalled();
    expect(tx.eventRegistration.count).not.toHaveBeenCalled();
  });

  it('records manual attendance for an active registration and writes an audit record', async () => {
    const attendance = { id: 'attendance-1', eventId: 'event-1', memberId: 'member-1' };
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'event-1' }]),
      event: { findFirst: jest.fn().mockResolvedValue({ id: 'event-1', status: 'PUBLISHED' }) },
      eventRegistration: { findFirst: jest.fn().mockResolvedValue({ id: 'registration-1' }) },
      eventAttendance: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue(attendance),
      },
      auditLog: { create: jest.fn().mockResolvedValue({ id: 'audit-1' }) },
    };
    prisma.$transaction.mockImplementation(async (callback: (client: typeof tx) => unknown) => callback(tx));

    await expect(service.checkIn('org-1', 'admin-1', 'event-1', { memberId: 'member-1' }))
      .resolves.toEqual(attendance);

    expect(tx.eventAttendance.findUnique).toHaveBeenCalledWith({ where: { registrationId: 'registration-1' } });
    expect(tx.eventAttendance.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        organizationId: 'org-1',
        eventId: 'event-1',
        memberId: 'member-1',
        registrationId: 'registration-1',
        checkedInBy: 'admin-1',
        method: 'MANUAL',
      }),
    }));
    expect(tx.auditLog.create).toHaveBeenCalled();
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: 'Serializable' });
  });

  it('rejects a duplicate attendance record without creating another check-in', async () => {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'event-1' }]),
      event: { findFirst: jest.fn().mockResolvedValue({ id: 'event-1', status: 'PUBLISHED' }) },
      eventRegistration: { findFirst: jest.fn().mockResolvedValue({ id: 'registration-1' }) },
      eventAttendance: {
        findUnique: jest.fn().mockResolvedValue({ id: 'existing-attendance' }),
        create: jest.fn(),
      },
      auditLog: { create: jest.fn() },
    };
    prisma.$transaction.mockImplementation(async (callback: (client: typeof tx) => unknown) => callback(tx));

    await expect(service.checkIn('org-1', 'admin-1', 'event-1', { memberId: 'member-1' }))
      .rejects.toThrow('Attendance has already been recorded.');
    expect(tx.eventAttendance.create).not.toHaveBeenCalled();
    expect(tx.auditLog.create).not.toHaveBeenCalled();
  });

  it('dispatches one idempotent 24-hour reminder to active registrants', async () => {
    const notifications = { notifyMemberEvent: jest.fn().mockResolvedValue({ status: 'SENT' }) };
    service = new EventsService(prisma as unknown as PrismaService, notifications as any);
    prisma.event.findMany.mockResolvedValue([{
      id: 'event-1', organizationId: 'org-1', title: 'Annual Meeting',
      startsAt: new Date('2027-01-10T10:00:00.000Z'),
      registrations: [{ memberId: 'member-1' }, { memberId: 'member-2' }],
    }]);

    await service.processUpcomingReminders();

    expect(prisma.event.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ status: 'PUBLISHED', startsAt: expect.objectContaining({ gte: expect.any(Date), lt: expect.any(Date) }) }),
    }));
    expect(notifications.notifyMemberEvent).toHaveBeenCalledTimes(2);
    expect(notifications.notifyMemberEvent).toHaveBeenCalledWith(
      'member-1', 'org-1', 'event-1', 'reminder-24h',
      'Reminder: Annual Meeting is tomorrow', expect.stringContaining('Annual Meeting'),
    );
  });


  it('exposes only explicitly published upcoming KUHRSA events through the public projection', async () => {
    prisma.event.findMany.mockResolvedValue([]);
    await service.findPublicEvents();
    const query = prisma.event.findMany.mock.calls[0][0];
    expect(query.where).toEqual(expect.objectContaining({
      organization: { code: 'KUHRSA' },
      status: 'PUBLISHED',
      endsAt: expect.objectContaining({ gte: expect.any(Date) }),
    }));
    expect(query.select).not.toHaveProperty('registrations');
    expect(query.select).not.toHaveProperty('attendances');
  });

  it('rejects malformed QR credentials before attempting attendance writes', async () => {
    await expect(service.checkInWithQr('org-123', 'user-123', 'event-123', { token: 'not-a-signed-token' }))
      .rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

});
