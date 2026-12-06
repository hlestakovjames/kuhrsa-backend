/**
 * Pure, purpose-aware membership eligibility policy evaluator.
 *
 * This module consumes an explicit source snapshot. It performs no I/O,
 * authorization, payment lookup, audit write, or membership state mutation.
 * Callers must load authoritative facts and persist consequential decisions
 * through the owning workflow.
 */

export type EligibilityPurpose =
  | 'ACTIVE_MEMBERSHIP'
  | 'MEMBER_SERVICE'
  | 'VOTE'
  | 'ELECTIVE_CANDIDACY'
  | 'APPOINTMENT';

export type EligibilityReasonCode =
  | 'MEMBER_NOT_FOUND'
  | 'ORGANIZATION_MISMATCH'
  | 'MEMBER_NOT_ACTIVE'
  | 'ACTIVATION_INCOMPLETE'
  | 'USER_ACCOUNT_NOT_ACTIVE'
  | 'NO_ACTIVE_MEMBERSHIP_PERIOD'
  | 'MEMBERSHIP_PERIOD_PENDING'
  | 'MEMBERSHIP_PERIOD_EXPIRED'
  | 'MEMBERSHIP_PERIOD_CONFLICT'
  | 'CATEGORY_NOT_ELIGIBLE'
  | 'POSITION_SELECTION_METHOD_UNDEFINED'
  | 'STUDENT_DURATION_UNVERIFIED'
  | 'STUDENT_MEMBERSHIP_LIMIT_REACHED'
  | 'ALUMNI_GRADUATION_UNCONFIRMED'
  | 'POLICY_REVIEW_REQUIRED'
  | 'DISCIPLINARY_CASE_PRESENT'
  | 'OUTSTANDING_DEBT'
  | 'MEMBERSHIP_BALANCE_OUTSTANDING'
  | 'SOURCE_DATA_INCONSISTENT';

export interface EligibilityMembershipPeriod {
  status: 'PENDING' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED';
  startsAt: Date;
  endsAt: Date;
}

export interface EligibilityMemberSnapshot {
  organizationId: string;
  category: 'STUDENT' | 'ALUMNI' | 'LECTURER';
  status: 'PENDING' | 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' | 'ARCHIVED';
  activationStatus: 'NOT_REQUIRED' | 'PENDING' | 'COMPLETED' | 'EXPIRED';
  userStatus: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED' | 'LOCKED' | null;
  /** Must be true only for an explicitly approved legacy exemption. */
  legacyActivationExemptionApproved?: boolean;
  /** Verified four-year entitlement result, supplied by authoritative records. */
  studentEntitlement: 'VERIFIED' | 'UNVERIFIED' | 'LIMIT_REACHED' | 'NOT_APPLICABLE';
  /** Graduation confirmation, not merely a graduation year value. */
  graduationStatus: 'CONFIRMED' | 'UNCONFIRMED' | 'NOT_APPLICABLE';
  disciplinaryStatus?: 'CLEAR' | 'UNDER_REVIEW' | 'SANCTIONED';
  hasOutstandingDebt?: boolean;
  hasOutstandingMembershipBalance?: boolean;
  membershipPeriods: EligibilityMembershipPeriod[];
}

export interface EvaluateMembershipEligibilityInput {
  organizationId: string;
  member: EligibilityMemberSnapshot | null;
  purpose: EligibilityPurpose;
  evaluatedAt: Date;
  /** Set only for workflows requiring an active authenticated user account. */
  requiresActiveUser?: boolean;
  /** Appointment policy is not approved; this flag cannot override that gate. */
  positionSelectionMethod?: 'ELECTIVE' | 'APPOINTED';
}

export interface EligibilityDecision {
  eligible: boolean;
  purpose: EligibilityPurpose;
  evaluatedAt: Date;
  policyVersion: 'KUHRSA-MEMBERSHIP-ELIGIBILITY-2';
  reasonCodes: EligibilityReasonCode[];
}

function addReason(
  reasons: EligibilityReasonCode[],
  reason: EligibilityReasonCode,
): void {
  if (!reasons.includes(reason)) reasons.push(reason);
}

function overlaps(
  first: EligibilityMembershipPeriod,
  second: EligibilityMembershipPeriod,
): boolean {
  return (
    first.startsAt.getTime() < second.endsAt.getTime() &&
    second.startsAt.getTime() < first.endsAt.getTime()
  );
}

/**
 * Evaluate eligibility against a caller-provided authoritative snapshot.
 * The same input snapshot and evaluation instant always produce the same result.
 */
export function evaluateMembershipEligibility(
  input: EvaluateMembershipEligibilityInput,
): EligibilityDecision {
  const reasons: EligibilityReasonCode[] = [];
  const evaluatedAt = input.evaluatedAt;

  if (!(evaluatedAt instanceof Date) || !Number.isFinite(evaluatedAt.getTime())) {
    addReason(reasons, 'SOURCE_DATA_INCONSISTENT');
  }

  const member = input.member;
  if (!member) {
    addReason(reasons, 'MEMBER_NOT_FOUND');
  } else {
    if (member.organizationId !== input.organizationId) {
      addReason(reasons, 'ORGANIZATION_MISMATCH');
    }

    if (member.status !== 'ACTIVE') {
      addReason(reasons, 'MEMBER_NOT_ACTIVE');
    }

    const activationComplete =
      member.activationStatus === 'COMPLETED' ||
      (member.activationStatus === 'NOT_REQUIRED' &&
        member.legacyActivationExemptionApproved === true);
    if (!activationComplete) {
      addReason(reasons, 'ACTIVATION_INCOMPLETE');
    }

    if (input.requiresActiveUser) {
      if (member.userStatus !== 'ACTIVE') {
        addReason(reasons, 'USER_ACCOUNT_NOT_ACTIVE');
      }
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

    if (malformedPeriod) {
      addReason(reasons, 'SOURCE_DATA_INCONSISTENT');
    } else {
      const activePeriods = periods.filter((period) => period.status === 'ACTIVE');
      for (let i = 0; i < activePeriods.length; i += 1) {
        for (let j = i + 1; j < activePeriods.length; j += 1) {
          if (overlaps(activePeriods[i], activePeriods[j])) {
            addReason(reasons, 'MEMBERSHIP_PERIOD_CONFLICT');
          }
        }
      }

      const currentPeriods = activePeriods.filter(
        (period) =>
          period.startsAt.getTime() <= evaluatedAt.getTime() &&
          evaluatedAt.getTime() < period.endsAt.getTime(),
      );

      if (currentPeriods.length > 1) {
        addReason(reasons, 'MEMBERSHIP_PERIOD_CONFLICT');
      } else if (currentPeriods.length === 0) {
        const pendingCurrent = periods.some(
          (period) =>
            period.status === 'PENDING' &&
            period.startsAt.getTime() <= evaluatedAt.getTime() &&
            evaluatedAt.getTime() < period.endsAt.getTime(),
        );
        const hasExpiredPeriod = periods.some(
          (period) =>
            (period.status === 'EXPIRED' || period.status === 'ACTIVE') &&
            period.endsAt.getTime() <= evaluatedAt.getTime(),
        );

        if (pendingCurrent) {
          addReason(reasons, 'MEMBERSHIP_PERIOD_PENDING');
        } else if (hasExpiredPeriod) {
          addReason(reasons, 'MEMBERSHIP_PERIOD_EXPIRED');
        } else {
          addReason(reasons, 'NO_ACTIVE_MEMBERSHIP_PERIOD');
        }
      }
    }

    if (member.category === 'STUDENT') {
      if (member.studentEntitlement === 'UNVERIFIED' ||
          member.studentEntitlement === 'NOT_APPLICABLE') {
        addReason(reasons, 'STUDENT_DURATION_UNVERIFIED');
      } else if (member.studentEntitlement === 'LIMIT_REACHED') {
        addReason(reasons, 'STUDENT_MEMBERSHIP_LIMIT_REACHED');
      }
    }

    if (
      (input.purpose === 'VOTE' || input.purpose === 'ELECTIVE_CANDIDACY') &&
      member.category !== 'STUDENT'
    ) {
      addReason(reasons, 'CATEGORY_NOT_ELIGIBLE');
    }

    if (member.category === 'ALUMNI' &&
        member.graduationStatus !== 'CONFIRMED') {
      addReason(reasons, 'ALUMNI_GRADUATION_UNCONFIRMED');
    }

    if (input.purpose === 'VOTE' && member.hasOutstandingMembershipBalance === true) {
      addReason(reasons, 'MEMBERSHIP_BALANCE_OUTSTANDING');
    }

    if (input.purpose === 'ELECTIVE_CANDIDACY') {
      if (member.hasOutstandingDebt === true) {
        addReason(reasons, 'OUTSTANDING_DEBT');
      }
      if (member.disciplinaryStatus !== 'CLEAR') {
        addReason(reasons, 'DISCIPLINARY_CASE_PRESENT');
      }
      if (!input.positionSelectionMethod) {
        addReason(reasons, 'POSITION_SELECTION_METHOD_UNDEFINED');
      } else if (input.positionSelectionMethod !== 'ELECTIVE') {
        addReason(reasons, 'CATEGORY_NOT_ELIGIBLE');
      }
    }

    if (input.purpose === 'APPOINTMENT') {
      // The owner has confirmed vice positions are appointed, but has not
      // approved the category/authority/qualification matrix for appointments.
      addReason(reasons, 'POLICY_REVIEW_REQUIRED');
    }
  }

  return {
    eligible: reasons.length === 0,
    purpose: input.purpose,
    evaluatedAt: new Date(evaluatedAt instanceof Date && Number.isFinite(evaluatedAt.getTime())
      ? evaluatedAt.getTime()
      : 0),
    policyVersion: 'KUHRSA-MEMBERSHIP-ELIGIBILITY-2',
    reasonCodes: reasons,
  };
}
