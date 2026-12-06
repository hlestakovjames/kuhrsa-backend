import { ConflictException } from '@nestjs/common';
import { ElectionVoterRollService } from './election-voter-roll.service';

describe('ElectionVoterRollService', () => {
  const now = new Date();
  const cycle = {
    id: 'cycle-1',
    organizationId: 'org-1',
    nominationsCloseAt: new Date(now.getTime() - 2 * 60 * 60 * 1000),
    votingStartsAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
    commission: { status: 'ACTIVE' },
  };

  const tx = {
    voterRollSnapshot: {
      create: jest.fn().mockImplementation(({ data }) => ({ id: 'snapshot-1', ...data })),
    },
    voterRollEntry: { createMany: jest.fn().mockResolvedValue({ count: 2 }) },
    auditLog: { create: jest.fn().mockResolvedValue({ id: 'audit-1' }) },
  };

  const prisma = {
    electionCycle: { findFirst: jest.fn() },
    electionApplication: { count: jest.fn() },
    voterRollSnapshot: { findUnique: jest.fn(), findFirst: jest.fn() },
    member: { findMany: jest.fn() },
    $transaction: jest.fn((callback: (client: typeof tx) => unknown) => callback(tx)),
  };

  let service: ElectionVoterRollService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new ElectionVoterRollService(prisma as never);
    prisma.electionCycle.findFirst.mockResolvedValue(cycle);
    prisma.electionApplication.count.mockResolvedValue(0);
    prisma.voterRollSnapshot.findUnique.mockResolvedValue(null);
    prisma.member.findMany.mockResolvedValue([
      {
        id: 'member-eligible',
        memberNumber: 'KUHRSA001',
        organizationId: 'org-1',
        category: 'STUDENT',
        status: 'ACTIVE',
        activationStatus: 'COMPLETED',
        studentEntitlementStatus: 'VERIFIED',
        user: null,
        memberCharges: [],
        membershipPeriods: [{
          status: 'ACTIVE',
          startsAt: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000),
          endsAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
        }],
      },
      {
        id: 'member-ineligible',
        memberNumber: 'KUHRSA002',
        organizationId: 'org-1',
        category: 'STUDENT',
        memberCharges: [{ id: 'charge-1' }],
        status: 'ACTIVE',
        activationStatus: 'COMPLETED',
        studentEntitlementStatus: 'VERIFIED',
        user: null,
        membershipPeriods: [{
          status: 'ACTIVE',
          startsAt: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000),
          endsAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
        }],
      },
    ]);
    tx.voterRollSnapshot.create.mockImplementation(({ data }) => ({ id: 'snapshot-1', ...data }));
  });

  it('requires an active IEC before freezing the voter roll', async () => {
    prisma.electionCycle.findFirst.mockResolvedValue({ ...cycle, commission: null });

    await expect(service.freeze('org-1', 'commissioner-1', 'cycle-1', {
      cutoffAt: new Date(now.getTime() - 60 * 60 * 1000).toISOString(),
      approvalReference: 'IEC/RES/001',
    })).rejects.toBeInstanceOf(ConflictException);

    expect(prisma.member.findMany).not.toHaveBeenCalled();
  });

  it('blocks freezing while submitted candidate applications remain unreviewed', async () => {
    prisma.electionApplication.count.mockResolvedValue(1);

    await expect(service.freeze('org-1', 'commissioner-1', 'cycle-1', {
      cutoffAt: new Date(now.getTime() - 60 * 60 * 1000).toISOString(),
      approvalReference: 'IEC/RES/001',
    })).rejects.toBeInstanceOf(ConflictException);

    expect(prisma.member.findMany).not.toHaveBeenCalled();
  });

  it('stores an immutable snapshot with policy-evaluated eligible and ineligible counts', async () => {
    const result = await service.freeze('org-1', 'commissioner-1', 'cycle-1', {
      cutoffAt: new Date(now.getTime() - 60 * 60 * 1000).toISOString(),
      approvalReference: 'IEC/RES/001',
    });

    expect(result).toMatchObject({
      id: 'snapshot-1',
      eligibleCount: 1,
      ineligibleCount: 1,
      policyVersion: 'KUHRSA-MEMBERSHIP-ELIGIBILITY-2',
      approvalReference: 'IEC/RES/001',
    });
    expect(result.snapshotHash).toMatch(/^[a-f0-9]{64}$/);
    expect(tx.voterRollEntry.createMany).toHaveBeenCalledWith({
      data: expect.arrayContaining([
        expect.objectContaining({ memberNumber: 'KUHRSA001', eligible: true }),
        expect.objectContaining({ memberNumber: 'KUHRSA002', eligible: false, reasonCodes: expect.arrayContaining(['MEMBERSHIP_BALANCE_OUTSTANDING']) }),
      ]),
    });
    expect(tx.auditLog.create).toHaveBeenCalled();
  });
});
