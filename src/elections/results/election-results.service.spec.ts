import { ConflictException } from '@nestjs/common';
import { ElectionResultsService } from './election-results.service';

describe('ElectionResultsService', () => {
  const now = new Date();
  const cycle = {
    id: 'cycle-1',
    organizationId: 'org-1',
    status: 'TALLY_PENDING',
    ballotMethod: 'PHYSICAL',
    votingStartsAt: new Date(now.getTime() - 2 * 60 * 60 * 1000),
    votingEndsAt: new Date(now.getTime() - 60 * 60 * 1000),
  };
  const tx = {
    electionCycle: { updateMany: jest.fn().mockResolvedValue({ count: 1 }), findFirstOrThrow: jest.fn() },
    electionTally: { create: jest.fn() },
    electionPetition: { create: jest.fn(), update: jest.fn(), updateMany: jest.fn(), findFirstOrThrow: jest.fn() },
    electionPetitionConflict: { create: jest.fn() },
    auditLog: { create: jest.fn().mockResolvedValue({ id: 'audit-1' }) },
  };
  const prisma = {
    electionCycle: { findFirst: jest.fn(), findMany: jest.fn() },
    electoralCommission: { findFirst: jest.fn() },
    member: { findFirst: jest.fn() },
    voterRollSnapshot: { findUnique: jest.fn() },
    electionApplication: { findMany: jest.fn(), findFirst: jest.fn(), count: jest.fn() },
    electionTally: { findFirst: jest.fn(), findUnique: jest.fn() },
    electionPetition: { findFirst: jest.fn(), findMany: jest.fn(), count: jest.fn() },
    electionPetitionConflict: { findUnique: jest.fn(), findMany: jest.fn() },
    voterRollEntry: { findFirst: jest.fn() },
    $transaction: jest.fn((callback: (client: typeof tx) => unknown) => callback(tx)),
  };
  let service: ElectionResultsService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new ElectionResultsService(prisma as never);
    prisma.electionCycle.findFirst.mockResolvedValue(cycle);
    prisma.member.findFirst.mockResolvedValue({ id: 'member-iec' });
    prisma.electoralCommission.findFirst.mockResolvedValue({
      id: 'commission-1',
      status: 'ACTIVE',
      commissioners: [{ id: 'commissioner-1', memberId: 'member-iec', status: 'APPROVED' }],
    });
    prisma.voterRollSnapshot.findUnique.mockResolvedValue({ id: 'snapshot-1', eligibleCount: 20 });
    prisma.electionApplication.findMany.mockResolvedValue([
      { id: 'application-1', positionId: 'position-1' },
      { id: 'application-2', positionId: 'position-1' },
    ]);
    tx.electionTally.create.mockResolvedValue({ id: 'tally-1', declaredAt: now });
    tx.electionCycle.findFirstOrThrow.mockResolvedValue({ ...cycle, status: 'PETITIONS' });
  });

  it('keeps electronic voting disabled even when an electronic method was configured', async () => {
    prisma.electionCycle.findFirst.mockResolvedValue({
      ...cycle,
      status: 'CAMPAIGN',
      ballotMethod: 'ELECTRONIC',
      votingStartsAt: new Date(now.getTime() - 1000),
      votingEndsAt: new Date(now.getTime() + 60_000),
    });

    await expect(service.openVoting('org-1', 'user-1', 'cycle-1')).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'ELECTRONIC_BALLOT_ENGINE_NOT_AVAILABLE' }),
    });
    expect(tx.electionCycle.updateMany).not.toHaveBeenCalled();
  });

  it('requires every approved candidate for every approved position in the physical tally', async () => {
    await expect(service.recordTally('org-1', 'user-1', 'cycle-1', {
      evidenceReference: 'POLL/COUNT/01',
      iecResolutionReference: 'IEC/RES/01',
      results: [{
        positionId: 'position-1',
        candidates: [{ applicationId: 'application-1', votes: 12 }],
      }],
    })).rejects.toBeInstanceOf(ConflictException);

    expect(tx.electionTally.create).not.toHaveBeenCalled();
  });

  it('records a physical tally and moves the cycle into the petition window', async () => {
    const result = await service.recordTally('org-1', 'user-1', 'cycle-1', {
      evidenceReference: 'POLL/COUNT/01',
      iecResolutionReference: 'IEC/RES/01',
      results: [{
        positionId: 'position-1',
        candidates: [
          { applicationId: 'application-1', votes: 12 },
          { applicationId: 'application-2', votes: 6 },
        ],
        validVotes: 18,
        invalidVotes: 1,
      }],
    });

    expect(result).toMatchObject({ id: 'tally-1' });
    expect(tx.electionCycle.updateMany).toHaveBeenCalledWith({
      where: { id: 'cycle-1', organizationId: 'org-1', status: 'TALLY_PENDING' },
      data: { status: 'PETITIONS' },
    });
    expect(tx.electionTally.create).toHaveBeenCalled();
    expect(tx.auditLog.create).toHaveBeenCalled();
  });

  it('blocks final results until the full 48-hour petition window expires', async () => {
    prisma.electionCycle.findFirst.mockResolvedValue({ ...cycle, status: 'PETITIONS' });
    prisma.electionTally.findUnique.mockResolvedValue({ declaredAt: new Date() });

    await expect(service.finalizeResults('org-1', 'user-1', 'cycle-1', 'IEC/FINAL/01')).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'PETITION_WINDOW_NOT_EXPIRED' }),
    });
    expect(tx.electionCycle.updateMany).not.toHaveBeenCalled();
  });
});
