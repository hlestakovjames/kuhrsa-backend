import { ConflictException, ForbiddenException } from '@nestjs/common';
import { ElectionsService } from './elections.service';

describe('ElectionsService internal IEC officer election', () => {
  const approved = Array.from({ length: 7 }, (_, index) => ({
    id: `commissioner-${index + 1}`, memberId: `member-${index + 1}`,
    fullName: `Commissioner ${index + 1}`, status: 'APPROVED',
  }));
  const input = {
    commissionerId: 'commissioner-2', office: 'CHAIRPERSON' as const,
    electionDate: '2026-12-01', resolutionReference: 'IEC-MINUTES-001',
    votersPresent: 7, votesFor: 5, votesAgainst: 1, abstentions: 1,
  };

  it('records a collective office election with meeting evidence and a vote breakdown', async () => {
    const created = { id: 'decision-1', ...input, electionDate: new Date('2026-12-01T00:00:00.000Z') };
    const updated = { ...approved[1], office: 'CHAIRPERSON' };
    const tx = {
      iecOfficerElection: { findFirst: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue(created) },
      electoralCommissioner: { update: jest.fn().mockResolvedValue(updated) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma = {
      electoralCommission: { findFirst: jest.fn().mockResolvedValue({ id: 'commission-1', status: 'ACTIVE', commissioners: approved }) },
      member: { findFirst: jest.fn().mockResolvedValue({ id: 'member-1' }) },
      $transaction: jest.fn((callback) => callback(tx)),
    };
    const service = new ElectionsService(prisma as any);
    const result = await service.electInternalOffice('org-1', 'commissioner-user-1', 'commission-1', input);
    expect(result.election.resolutionReference).toBe('IEC-MINUTES-001');
    expect(tx.iecOfficerElection.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      office: 'CHAIRPERSON', selectedCommissionerId: 'commissioner-2',
      votersPresent: 7, votesFor: 5, votesAgainst: 1, abstentions: 1,
    }) }));
    expect(tx.electoralCommissioner.update).toHaveBeenCalled();
    expect(tx.auditLog.create).toHaveBeenCalled();
  });

  it('rejects a non-Commissioner actor', async () => {
    const prisma = {
      electoralCommission: { findFirst: jest.fn().mockResolvedValue({ id: 'commission-1', status: 'ACTIVE', commissioners: approved }) },
      member: { findFirst: jest.fn().mockResolvedValue({ id: 'outsider-member' }) },
    };
    const service = new ElectionsService(prisma as any);
    await expect(service.electInternalOffice('org-1', 'outsider', 'commission-1', input))
      .rejects.toMatchObject({ response: { code: 'IEC_COMMISSIONER_ONLY' } });
  });

  it('rejects vote counts that do not reconcile to attendees', async () => {
    const prisma = {
      electoralCommission: { findFirst: jest.fn().mockResolvedValue({ id: 'commission-1', status: 'ACTIVE', commissioners: approved }) },
      member: { findFirst: jest.fn().mockResolvedValue({ id: 'member-1' }) },
    };
    const service = new ElectionsService(prisma as any);
    await expect(service.electInternalOffice('org-1', 'commissioner-user-1', 'commission-1', {
      ...input, votesFor: 4,
    })).rejects.toMatchObject({ response: { code: 'IEC_INTERNAL_ELECTION_EVIDENCE_INVALID' } });
  });
  it('rejects invalid election schedule dates before opening a database transaction', async () => {
    const service = new ElectionsService({} as any);

    await expect(service.createCycle('org-1', 'admin-1', {
      code: 'KUHRSA-2027',
      title: 'KUHRSA Executive Elections 2027',
      nominationsOpenAt: '2026-02-30',
    })).rejects.toMatchObject({
      response: { code: 'INVALID_ELECTION_CYCLE_DATE' },
    });
  });

});
