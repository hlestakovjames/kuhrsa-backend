import {
  EligibilityMemberSnapshot,
  EligibilityReasonCode,
  evaluateMembershipEligibility,
} from './membership-eligibility';

export type MemberServiceAccessRule =
  | 'PUBLIC'
  | 'ACCOUNT_SUPPORT'
  | 'LIMITED_FORMER_MEMBER'
  | 'CURRENT_MEMBER'
  | 'STAFF_ONLY';

export type MemberServiceAccessReasonCode =
  | 'ACCESS_GRANTED_PUBLIC'
  | 'ACCESS_GRANTED_ACCOUNT_SUPPORT'
  | 'ACCESS_GRANTED_CURRENT_MEMBER'
  | 'ACCESS_GRANTED_LIMITED_FORMER_MEMBER'
  | 'MEMBER_NOT_FOUND'
  | 'ORGANIZATION_MISMATCH'
  | 'STAFF_PERMISSION_REQUIRED'
  | 'SERVICE_POLICY_UNCLASSIFIED'
  | 'MEMBER_ACCOUNT_NOT_ACTIVE'
  | 'MEMBER_NOT_ACTIVATED'
  | 'MEMBER_SUSPENDED_OR_ARCHIVED'
  | 'NO_PREVIOUS_MEMBERSHIP_PERIOD'
  | 'MEMBERSHIP_LAPSE_DELAY_NOT_ELAPSED'
  | 'LIMITED_ACCESS_WINDOW_EXPIRED'
  | 'SERVICE_NOT_INCLUDED_IN_LIMITED_ACCESS'
  | 'MEMBER_CATEGORY_NOT_INCLUDED'
  | 'INVALID_ACCESS_CONFIGURATION'
  | 'SOURCE_DATA_INCONSISTENT'
  | 'CURRENT_MEMBERSHIP_REQUIRED'
  | 'MEMBERSHIP_NOT_LAPSED'
  | 'FUTURE_MEMBERSHIP_PERIOD_EXISTS'
  | EligibilityReasonCode;

export interface MemberServiceAccessConfiguration {
  /** Organization-scoped, audited configuration version. */
  version: string;
  /** Delay from the authoritative membership period end before limited access begins. */
  delayAfterExpiryMs: number;
  /** null means the owner explicitly configured an unlimited window. */
  limitedWindowMs: number | null;
  /** Catalogue service codes allowed during the limited former-member window. */
  allowedServiceCodes: readonly string[];
  /** Omit to apply no category-specific restriction. */
  allowedCategories?: readonly EligibilityMemberSnapshot['category'][];
}

export interface EvaluateMemberServiceAccessInput {
  organizationId: string;
  member: EligibilityMemberSnapshot | null;
  serviceCode: string;
  accessRule: MemberServiceAccessRule | null;
  evaluatedAt: Date;
  configuration?: MemberServiceAccessConfiguration;
}

export interface MemberServiceAccessDecision {
  eligible: boolean;
  serviceCode: string;
  accessRule: MemberServiceAccessRule | null;
  evaluatedAt: Date;
  policyVersion: string | null;
  reasonCodes: MemberServiceAccessReasonCode[];
  /** The period end used for a former-member decision; never a client-supplied date. */
  priorMembershipEndedAt?: Date;
}

function denied(
  input: EvaluateMemberServiceAccessInput,
  reason: MemberServiceAccessReasonCode,
  policyVersion: string | null = input.configuration?.version ?? null,
): MemberServiceAccessDecision {
  return {
    eligible: false,
    serviceCode: input.serviceCode,
    accessRule: input.accessRule,
    evaluatedAt: new Date(
      Number.isFinite(input.evaluatedAt?.getTime?.())
        ? input.evaluatedAt.getTime()
        : 0,
    ),
    policyVersion,
    reasonCodes: [reason],
  };
}

/**
 * Evaluate catalogue-specific member service access from an authoritative
 * membership snapshot and effective organization configuration.
 *
 * This is a pure entitlement decision, not an authentication or permission
 * grant. Callers must still enforce AI-01 session, ownership and staff ACLs.
 */
export function evaluateMemberServiceAccess(
  input: EvaluateMemberServiceAccessInput,
): MemberServiceAccessDecision {
  const { accessRule, member, evaluatedAt, serviceCode } = input;

  if (!(evaluatedAt instanceof Date) || !Number.isFinite(evaluatedAt.getTime())) {
    return denied(input, 'SOURCE_DATA_INCONSISTENT');
  }

  if (accessRule === 'PUBLIC') {
    return {
      eligible: true,
      serviceCode,
      accessRule,
      evaluatedAt: new Date(evaluatedAt),
      policyVersion: input.configuration?.version ?? null,
      reasonCodes: ['ACCESS_GRANTED_PUBLIC'],
    };
  }

  if (accessRule === 'ACCOUNT_SUPPORT') {
    return {
      eligible: true,
      serviceCode,
      accessRule,
      evaluatedAt: new Date(evaluatedAt),
      policyVersion: input.configuration?.version ?? null,
      reasonCodes: ['ACCESS_GRANTED_ACCOUNT_SUPPORT'],
    };
  }

  if (!accessRule) return denied(input, 'SERVICE_POLICY_UNCLASSIFIED');
  if (accessRule === 'STAFF_ONLY') {
    return denied(input, 'STAFF_PERMISSION_REQUIRED');
  }
  if (!member) return denied(input, 'MEMBER_NOT_FOUND');
  if (member.organizationId !== input.organizationId) {
    return denied(input, 'ORGANIZATION_MISMATCH');
  }

  if (accessRule === 'CURRENT_MEMBER') {
    const decision = evaluateMembershipEligibility({
      organizationId: input.organizationId,
      member,
      purpose: 'MEMBER_SERVICE',
      evaluatedAt,
      requiresActiveUser: true,
    });
    return {
      eligible: decision.eligible,
      serviceCode,
      accessRule,
      evaluatedAt: new Date(evaluatedAt),
      policyVersion: decision.policyVersion,
      reasonCodes: decision.eligible
        ? ['ACCESS_GRANTED_CURRENT_MEMBER']
        : decision.reasonCodes as MemberServiceAccessReasonCode[],
    };
  }

  const config = input.configuration;
  if (
    !config ||
    !config.version.trim() ||
    !Number.isFinite(config.delayAfterExpiryMs) ||
    config.delayAfterExpiryMs < 0 ||
    (config.limitedWindowMs !== null &&
      (!Number.isFinite(config.limitedWindowMs) || config.limitedWindowMs < 0)) ||
    !Array.isArray(config.allowedServiceCodes)
  ) {
    return denied(input, 'INVALID_ACCESS_CONFIGURATION');
  }

  if (member.status === 'SUSPENDED' || member.status === 'ARCHIVED' ||
      member.status === 'PENDING') {
    return denied(input, 'MEMBER_SUSPENDED_OR_ARCHIVED');
  }
  // Former-member access is only for an explicitly inactive membership.
  // An ACTIVE member with no current period is inconsistent and must not be
  // silently reclassified as lapsed while lifecycle reconciliation is pending.
  if (member.status !== 'INACTIVE') {
    return denied(input, 'MEMBERSHIP_NOT_LAPSED');
  }
  if (member.activationStatus !== 'COMPLETED' &&
      !(member.activationStatus === 'NOT_REQUIRED' &&
        member.legacyActivationExemptionApproved === true)) {
    return denied(input, 'MEMBER_NOT_ACTIVATED');
  }
  if (member.userStatus !== 'ACTIVE') {
    return denied(input, 'MEMBER_ACCOUNT_NOT_ACTIVE');
  }
  if (
    config.allowedCategories &&
    !config.allowedCategories.includes(member.category)
  ) {
    return denied(input, 'MEMBER_CATEGORY_NOT_INCLUDED');
  }
  if (!config.allowedServiceCodes.includes(serviceCode)) {
    return denied(input, 'SERVICE_NOT_INCLUDED_IN_LIMITED_ACCESS');
  }

  const periods = member.membershipPeriods;
  const malformedPeriod = periods.some(
    (period) =>
      !(period.startsAt instanceof Date) ||
      !(period.endsAt instanceof Date) ||
      !Number.isFinite(period.startsAt.getTime()) ||
      !Number.isFinite(period.endsAt.getTime()) ||
      period.startsAt.getTime() >= period.endsAt.getTime(),
  );
  if (malformedPeriod) return denied(input, 'SOURCE_DATA_INCONSISTENT');

  const currentActivePeriod = periods.some(
    (period) =>
      period.status === 'ACTIVE' &&
      period.startsAt.getTime() <= evaluatedAt.getTime() &&
      evaluatedAt.getTime() < period.endsAt.getTime(),
  );
  if (currentActivePeriod) {
    return denied(input, 'CURRENT_MEMBERSHIP_REQUIRED');
  }

  // A pending or future active period represents a renewal/activation in
  // progress. Do not grant former-member access until that period is resolved.
  if (periods.some((period) => period.startsAt.getTime() > evaluatedAt.getTime())) {
    return denied(input, 'FUTURE_MEMBERSHIP_PERIOD_EXISTS');
  }

  const priorPeriods = periods.filter(
    (period) =>
      (period.status === 'ACTIVE' || period.status === 'EXPIRED') &&
      period.endsAt.getTime() <= evaluatedAt.getTime(),
  );
  if (priorPeriods.length === 0) {
    return denied(input, 'NO_PREVIOUS_MEMBERSHIP_PERIOD');
  }

  const orderedPriorPeriods = [...priorPeriods].sort(
    (left, right) => left.startsAt.getTime() - right.startsAt.getTime(),
  );
  for (let index = 1; index < orderedPriorPeriods.length; index += 1) {
    if (
      orderedPriorPeriods[index].startsAt.getTime() <
      orderedPriorPeriods[index - 1].endsAt.getTime()
    ) {
      return denied(input, 'SOURCE_DATA_INCONSISTENT');
    }
  }

  const latestPriorPeriod = priorPeriods.reduce((latest, period) =>
    period.endsAt.getTime() > latest.endsAt.getTime() ? period : latest,
  );
  const priorMembershipEndedAt = new Date(latestPriorPeriod.endsAt);
  const accessStartsAt = priorMembershipEndedAt.getTime() + config.delayAfterExpiryMs;

  if (evaluatedAt.getTime() < accessStartsAt) {
    return {
      ...denied(input, 'MEMBERSHIP_LAPSE_DELAY_NOT_ELAPSED', config.version),
      priorMembershipEndedAt,
    };
  }

  if (
    config.limitedWindowMs !== null &&
    evaluatedAt.getTime() >= accessStartsAt + config.limitedWindowMs
  ) {
    return {
      ...denied(input, 'LIMITED_ACCESS_WINDOW_EXPIRED', config.version),
      priorMembershipEndedAt,
    };
  }

  return {
    eligible: true,
    serviceCode,
    accessRule,
    evaluatedAt: new Date(evaluatedAt),
    policyVersion: config.version,
    reasonCodes: ['ACCESS_GRANTED_LIMITED_FORMER_MEMBER'],
    priorMembershipEndedAt,
  };
}
