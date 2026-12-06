import { ConflictException, ForbiddenException } from '@nestjs/common';
import { IecEstablishmentService } from './iec-establishment.service';

describe('IecEstablishmentService', () => {
  const organizationId = 'org-1';
  const creatorId = 'admin-1';
  const commissionId = 'iec-1';
  let service: IecEstablishmentService;
  let prisma: any;

  beforeEach(() => {
    prisma = {
      electionCycle: {
        findFirst: jest.fn().mockResolvedValue({ id: 'cycle-1', status: 'DRAFT' }),
      },
      electoralCommission: {
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue({
          id: commissionId,
          electionCycleId: 'cycle-1',
          status: 'SETUP',
          invitationReference: 'EB-INV-2026-01',
          invitationDate: new Date('2026-12-01T00:00:00.000Z'),
          createdBy: creatorId,
        }),
      },
      electoralCommissioner: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      auditLog: { create: jest.fn().mockResolvedValue({ id: 'audit-1' }) },
      $transaction: jest.fn(async (callback: (tx: any) => unknown) => callback(prisma)),
    };
    service = new IecEstablishmentService(prisma);
  });

  it('creates a non-operational IEC technical workspace from a valid Executive Board invitation', async () => {
    const result = await service.createCommission(organizationId, creatorId, 'cycle-1', {
      invitationReference: 'EB-INV-2026-01',
      invitationDate: '2026-12-01',
    });
    expect(result.status).toBe('SETUP');
    expect(prisma.electoralCommission.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        organizationId,
        electionCycleId: 'cycle-1',
        createdBy: creatorId,
        invitationReference: 'EB-INV-2026-01',
      }),
    }));
    expect(prisma.auditLog.create).toHaveBeenCalled();
  });

  it('requires exactly seven unique member numbers before nominee verification', async () => {
    prisma.electoralCommission.findFirst.mockResolvedValue({
      id: commissionId, status: 'SETUP', commissioners: [],
    });
    await expect(service.replaceCommissioners(organizationId, creatorId, commissionId, {
      memberNumbers: ['KUHRSA-1', 'KUHRSA-2', 'KUHRSA-3', 'KUHRSA-4', 'KUHRSA-5', 'KUHRSA-6'],
    })).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.member?.findMany).toBeUndefined();
  });

  it('prevents the technical setup creator from recording a GA decision on the same submission', async () => {
    prisma.electoralCommission.findFirst.mockResolvedValue({
      id: commissionId,
      status: 'AWAITING_GA_APPROVAL',
      createdBy: creatorId,
      commissioners: [{ id: 'nominee-1', status: 'PROPOSED' }],
    });
    await expect(service.recordCommissionerDecision(
      organizationId,
      creatorId,
      commissionId,
      'nominee-1',
      {
        decision: 'APPROVED',
        resolutionReference: 'GA-MIN-2026-01',
        decisionDate: '2026-12-01',
      },
    )).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('requires a reason when the General Assembly rejects an individual nominee', async () => {
    prisma.electoralCommission.findFirst.mockResolvedValue({
      id: commissionId,
      status: 'AWAITING_GA_APPROVAL',
      createdBy: 'different-creator',
      commissioners: [{ id: 'nominee-1', status: 'PROPOSED' }],
    });
    await expect(service.recordCommissionerDecision(
      organizationId,
      'ga-recorder-1',
      commissionId,
      'nominee-1',
      {
        decision: 'REJECTED',
        resolutionReference: 'GA-MIN-2026-01',
        decisionDate: '2026-12-01',
      },
    )).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
