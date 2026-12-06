import { ConflictException } from '@nestjs/common';
import { IecEstablishmentService } from './iec-establishment.service';

describe('IEC internal leadership election', () => {
  const organizationId = 'org-1';
  const actorUserId = 'commissioner-user-1';
  const commissionId = 'iec-1';
  let prisma: any;
  let service: IecEstablishmentService;

  beforeEach(() => {
    const commissioners = Array.from({ length: 7 }, (_, index) => ({
      id: `commissioner-${index + 1}`,
      memberId: `member-${index + 1}`,
      fullName: `Commissioner ${index + 1}`,
      status: 'APPROVED',
      office: null,
    }));
    prisma = {
      electoralCommission: {
        findFirst: jest.fn().mockResolvedValue({
          id: commissionId,
          organizationId,
          status: 'ACTIVE',
          commissioners,
        }),
        findFirstOrThrow: jest.fn().mockResolvedValue({
          id: commissionId,
          status: 'ACTIVE',
          commissioners,
        }),
      },
      electoralCommissioner: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      auditLog: { create: jest.fn().mockResolvedValue({ id: 'audit-1' }) },
      $transaction: jest.fn(async (callback: (tx: any) => unknown) => callback(prisma)),
    };
    service = new IecEstablishmentService(prisma);
  });

  it('records one internal office with meeting reference and vote breakdown', async () => {
    await service.electInternalOffice(organizationId, actorUserId, commissionId, {
      commissionerId: 'commissioner-1',
      office: 'CHAIRPERSON',
      electionDate: '2026-12-05',
      resolutionReference: 'IEC-MIN-2026-01',
      votersPresent: 6,
      votesFor: 3,
      votesAgainst: 2,
      abstentions: 1,
    });

    expect(prisma.electoralCommissioner.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        id: 'commissioner-1',
        commissionId,
        status: 'APPROVED',
        office: null,
      }),
      data: expect.objectContaining({
        office: 'CHAIRPERSON',
        officeElectionReference: 'IEC-MIN-2026-01',
        officeVotersPresent: 6,
        officeVotesFor: 3,
        officeVotesAgainst: 2,
        officeAbstentions: 1,
      }),
    }));
    expect(prisma.auditLog.create).toHaveBeenCalled();
  });

  it('does not apply an invented majority threshold', async () => {
    await expect(service.electInternalOffice(organizationId, actorUserId, commissionId, {
      commissionerId: 'commissioner-1',
      office: 'VICE_CHAIRPERSON',
      electionDate: '2026-12-05',
      resolutionReference: 'IEC-MIN-2026-02',
      votersPresent: 5,
      votesFor: 2,
      votesAgainst: 2,
      abstentions: 1,
    })).resolves.toBeDefined();
  });

  it('rejects vote totals that do not reconcile with attendance', async () => {
    await expect(service.electInternalOffice(organizationId, actorUserId, commissionId, {
      commissionerId: 'commissioner-1',
      office: 'SECRETARY',
      electionDate: '2026-12-05',
      resolutionReference: 'IEC-MIN-2026-03',
      votersPresent: 5,
      votesFor: 2,
      votesAgainst: 1,
      abstentions: 1,
    })).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects a Commissioner who is not approved in the selected IEC', async () => {
    prisma.electoralCommission.findFirst.mockResolvedValue({
      id: commissionId, status: 'ACTIVE',
      commissioners: [{ id: 'commissioner-x', status: 'PROPOSED', office: null }],
    });
    await expect(service.electInternalOffice(organizationId, actorUserId, commissionId, {
      commissionerId: 'commissioner-x',
      office: 'SECRETARY',
      electionDate: '2026-12-05',
      resolutionReference: 'IEC-MIN-2026-04',
      votersPresent: 5,
      votesFor: 3,
      votesAgainst: 1,
      abstentions: 1,
    })).rejects.toBeInstanceOf(Error);
  });

  it('rejects assigning an office already recorded for another Commissioner', async () => {
    prisma.electoralCommission.findFirst.mockResolvedValue({
      id: commissionId,
      status: 'ACTIVE',
      commissioners: [
        { id: 'commissioner-1', status: 'APPROVED', office: 'CHAIRPERSON' },
        ...Array.from({ length: 6 }, (_, index) => ({
          id: `commissioner-${index + 2}`, status: 'APPROVED', office: null,
        })),
      ],
    });
    await expect(service.electInternalOffice(organizationId, actorUserId, commissionId, {
      commissionerId: 'commissioner-2',
      office: 'CHAIRPERSON',
      electionDate: '2026-12-05',
      resolutionReference: 'IEC-MIN-2026-05',
      votersPresent: 5,
      votesFor: 3,
      votesAgainst: 1,
      abstentions: 1,
    })).rejects.toBeInstanceOf(ConflictException);
  });
});
