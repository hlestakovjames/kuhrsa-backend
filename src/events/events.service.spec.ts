import { BadRequestException } from '@nestjs/common';
import { EventsService } from './events.service';
import { PrismaService } from '../prisma/prisma.service';

describe('EventsService', () => {
  const prisma = {
    event: {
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
});
