import { hashVoterRoll } from './election-voter-roll';

describe('hashVoterRoll', () => {
  const base = {
    electionCycleId: 'cycle-1',
    cutoffAt: new Date('2026-09-01T00:00:00.000Z'),
    policyVersion: 'KUHRSA-MEMBERSHIP-ELIGIBILITY-1',
  };

  it('is deterministic regardless of input member order', () => {
    const first = hashVoterRoll({ ...base, eligibleMemberIds: ['member-b', 'member-a'] });
    const second = hashVoterRoll({ ...base, eligibleMemberIds: ['member-a', 'member-b'] });
    expect(first).toBe(second);
  });

  it('changes when the cutoff or eligible set changes', () => {
    const original = hashVoterRoll({ ...base, eligibleMemberIds: ['member-a'] });
    const changedCutoff = hashVoterRoll({ ...base, cutoffAt: new Date('2026-09-02T00:00:00.000Z'), eligibleMemberIds: ['member-a'] });
    const changedSet = hashVoterRoll({ ...base, eligibleMemberIds: ['member-a', 'member-b'] });
    expect(changedCutoff).not.toBe(original);
    expect(changedSet).not.toBe(original);
  });

  it('rejects duplicate member references', () => {
    expect(() => hashVoterRoll({ ...base, eligibleMemberIds: ['member-a', 'member-a'] })).toThrow('INVALID_VOTER_ROLL_MEMBER_SET');
  });

  it('rejects invalid cutoff values', () => {
    expect(() => hashVoterRoll({ ...base, cutoffAt: new Date(Number.NaN), eligibleMemberIds: [] })).toThrow('INVALID_VOTER_ROLL_HASH_INPUT');
  });
});
