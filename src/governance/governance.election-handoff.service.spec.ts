import { ConflictException } from '@nestjs/common';
import { GovernanceService } from './governance.service';

describe('GovernanceService election-to-governance handoff', () => {
  const organizationId = 'org-id';
  const actorUserId = 'governance-admin-id';
  const termStart = new Date('2026-01-01T00:00:00.000Z');
  const termEnd = new Date('2027-12-31T23:59:59.000Z');
  const startsAt = new Date('2026-12-01T00:00:00.000Z');
  const endsAt = new Date('2027-06-30T23:59:59.000Z');

  let service: GovernanceService;
  let prisma: any;
  let tx: any;

  const cycle = {
    id: 'cycle-id',
    code: 'KUHRSA-2026',
    status: 'ASSUMED',
    finalResultsAt: new Date('2026-11-20T10:00:00.000Z'),
    finalResultsResolutionReference: 'IEC-FINAL-01',
    oathCompletedAt: new Date('2026-11-25T10:00:00.000Z'),
    oathEvidenceReference: 'OATH-01',
    assumedAt: new Date('2026-11-26T10:00:00.000Z'),
    assumptionEvidenceReference: 'ASSUMPTION-01',
  };

  const term = {
    id: 'term-id',
    status: 'ACTIVE',
    startsAt: termStart,
    endsAt: termEnd,
  };

  const chairApplication = {
    id: 'chair-app-id',
    organizationId,
    electionCycleId: 'cycle-id',
    status: 'APPROVED',
    memberId: 'chair-member-id',
    runningMateMemberId: 'vice-member-id',
    runningMate: { id: 'vice-member-id', memberNumber: 'KUHRSA-002' },
    positionId: 'chair-position-id',
    position: {
      id: 'chair-position-id',
      code: 'CHAIRPERSON',
      selectionMethod: 'ELECTIVE',
      status: 'ACTIVE',
      operationallyEnabled: true,
    },
    member: { id: 'chair-member-id', memberNumber: 'KUHRSA-001' },
  };

  const dto = {
    electionCycleId: 'cycle-id',
    termId: 'term-id',
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
    winningApplicationIds: ['chair-app-id'],
  };

  beforeEach(() => {
    tx = {
      positionAssignment: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(async ({ data }: any) => ({
          id: `assignment-${data.positionId}`,
          ...data,
        })),
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    prisma = {
      electionCycle: { findFirst: jest.fn().mockResolvedValue(cycle) },
      term: { findFirst: jest.fn().mockResolvedValue(term) },
      electionTally: {
        findFirst: jest.fn().mockResolvedValue({
          results: [{
            positionId: 'chair-position-id',
            candidates: [
              { applicationId: 'chair-app-id', votes: 42 },
              { applicationId: 'chair-runner-up-id', votes: 18 },
            ],
          }],
        }),
      },
      electionApplication: {
        findMany: jest.fn().mockResolvedValue([chairApplication]),
      },
      position: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'vice-position-id',
          code: 'VICE_CHAIRPERSON',
        }),
      },
      positionAssignment: { findFirst: jest.fn() },
      auditLog: { create: jest.fn() },
      $transaction: jest.fn(async (callback: (client: any) => Promise<unknown>) => callback(tx)),
    };
    service = new GovernanceService(prisma);
  });

  it('rejects handoff until final-results, oath and assumption evidence are all present', async () => {
    prisma.electionCycle.findFirst.mockResolvedValue({
      ...cycle,
      assumptionEvidenceReference: null,
    });

    await expect(
      service.createElectionGovernanceHandoff(organizationId, actorUserId, dto as any),
    ).rejects.toMatchObject({
      response: { code: 'ELECTION_ASSUMPTION_AND_FINAL_RESULTS_REQUIRED' },
    });

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('requires the submitted applications to exactly match the official tally winners', async () => {
    prisma.electionTally.findFirst.mockResolvedValue({
      results: [{
        positionId: 'chair-position-id',
        candidates: [{ applicationId: 'different-app-id', votes: 42 }],
      }],
    });

    await expect(
      service.createElectionGovernanceHandoff(organizationId, actorUserId, dto as any),
    ).rejects.toMatchObject({
      response: { code: 'HANDOFF_MUST_INCLUDE_EVERY_UNIQUE_TALLY_WINNER' },
    });

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('creates the Chairperson and Vice Chairperson as one joint ticket and leaves both assignments pending', async () => {
    const result = await service.createElectionGovernanceHandoff(
      organizationId,
      actorUserId,
      dto as any,
    );

    expect(result.status).toBe('PENDING_GOVERNANCE_ACTIVATION');
    expect(result.assignments).toHaveLength(2);
    expect(result.assignments.map((assignment: any) => ({
      memberId: assignment.memberId,
      positionId: assignment.positionId,
      status: assignment.status,
    }))).toEqual([
      { memberId: 'chair-member-id', positionId: 'chair-position-id', status: 'PENDING' },
      { memberId: 'vice-member-id', positionId: 'vice-position-id', status: 'PENDING' },
    ]);
    expect(tx.positionAssignment.create).toHaveBeenCalledTimes(2);
    expect(tx.auditLog.create).toHaveBeenCalledTimes(2);
  });

  it('rejects a duplicate handoff detected inside the assignment transaction', async () => {
    tx.positionAssignment.findFirst.mockResolvedValueOnce({ id: 'existing-assignment' });

    await expect(
      service.createElectionGovernanceHandoff(organizationId, actorUserId, dto as any),
    ).rejects.toMatchObject({
      response: { code: 'ELECTION_HANDOFF_ALREADY_CREATED' },
    });

    expect(tx.positionAssignment.create).not.toHaveBeenCalled();
  });


  it('rejects an overlapping assignment for an executive position inside the transaction', async () => {
    tx.positionAssignment.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'existing-position-assignment' });

    await expect(
      service.createElectionGovernanceHandoff(organizationId, actorUserId, dto as any),
    ).rejects.toMatchObject({
      response: { code: 'POSITION_ALREADY_ASSIGNED' },
    });

    expect(tx.positionAssignment.create).not.toHaveBeenCalled();
  });

  it('rejects a member already assigned to another executive office in the selected term', async () => {
    tx.positionAssignment.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'existing-member-assignment' });

    await expect(
      service.createElectionGovernanceHandoff(organizationId, actorUserId, dto as any),
    ).rejects.toMatchObject({
      response: { code: 'MEMBER_ALREADY_ASSIGNED' },
    });

    expect(tx.positionAssignment.create).not.toHaveBeenCalled();
  });

  it('uses a serializable transaction for handoff creation', async () => {
    await service.createElectionGovernanceHandoff(organizationId, actorUserId, dto as any);

    expect(prisma.$transaction).toHaveBeenCalledWith(
      expect.any(Function),
      { isolationLevel: 'Serializable' },
    );
  });
});
