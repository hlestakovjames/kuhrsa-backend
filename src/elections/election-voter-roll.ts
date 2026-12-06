import { createHash } from 'node:crypto';

export interface VoterRollHashInput {
  electionCycleId: string;
  cutoffAt: Date;
  policyVersion: string;
  eligibleMemberIds: string[];
}

/** Deterministic integrity hash for a frozen voter roll; member IDs are never returned by this helper. */
export function hashVoterRoll(input: VoterRollHashInput): string {
  if (!input.electionCycleId.trim() || !input.policyVersion.trim() ||
      !(input.cutoffAt instanceof Date) || !Number.isFinite(input.cutoffAt.getTime())) {
    throw new Error('INVALID_VOTER_ROLL_HASH_INPUT');
  }
  const ids = [...input.eligibleMemberIds].sort();
  if (new Set(ids).size !== ids.length || ids.some((id) => !id.trim())) {
    throw new Error('INVALID_VOTER_ROLL_MEMBER_SET');
  }
  return createHash('sha256')
    .update([input.electionCycleId, input.cutoffAt.toISOString(), input.policyVersion, ...ids].join('|'))
    .digest('hex');
}
