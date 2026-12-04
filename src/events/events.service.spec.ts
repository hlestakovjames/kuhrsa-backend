import { BadRequestException } from '@nestjs/common';
import { EventsService } from './events.service';
import { PrismaService } from '../prisma/prisma.service';

describe('EventsService', () => {
  const prisma = {
    event: {
      findMany: jest.fn(),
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

    expect(tx.eventAttendance.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        organizationId: 'org-1',
        eventId: 'event-1',
        memberId: 'member-1',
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

});
