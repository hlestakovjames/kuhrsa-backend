import {
  EligibilityMemberSnapshot,
} from './membership-eligibility';
import {
  evaluateMemberServiceAccess,
  MemberServiceAccessConfiguration,
} from './member-service-access';

const now = new Date('2026-12-05T12:00:00.000Z');
const config: MemberServiceAccessConfiguration = {
  version: 'org-policy-v3',
  delayAfterExpiryMs: 7 * 24 * 60 * 60 * 1000,
  limitedWindowMs: 60 * 24 * 60 * 60 * 1000,
  allowedServiceCodes: ['ALUMNI_SUPPORT', 'PROFILE_ASSISTANCE'],
};

function formerMember(
  overrides: Partial<EligibilityMemberSnapshot> = {},
): EligibilityMemberSnapshot {
  return {
    organizationId: 'org-1',
    category: 'STUDENT',
    status: 'INACTIVE',
    activationStatus: 'COMPLETED',
    userStatus: 'ACTIVE',
    studentEntitlement: 'VERIFIED',
    graduationStatus: 'NOT_APPLICABLE',
    membershipPeriods: [{
      status: 'EXPIRED',
      startsAt: new Date('2025-09-01T00:00:00.000Z'),
      endsAt: new Date('2026-10-01T00:00:00.000Z'),
    }],
    ...overrides,
  };
}

function evaluate(
  member: EligibilityMemberSnapshot | null,
  overrides: Partial<Parameters<typeof evaluateMemberServiceAccess>[0]> = {},
) {
  return evaluateMemberServiceAccess({
    organizationId: 'org-1',
    member,
    serviceCode: 'ALUMNI_SUPPORT',
    accessRule: 'LIMITED_FORMER_MEMBER',
    evaluatedAt: now,
    configuration: config,
    ...overrides,
  });
}

describe('evaluateMemberServiceAccess', () => {
  it('allows public and account-support services without a member record', () => {
    expect(evaluate(null, { accessRule: 'PUBLIC' }).eligible).toBe(true);
    expect(evaluate(null, { accessRule: 'ACCOUNT_SUPPORT' }).eligible).toBe(true);
  });

  it('fails closed for an unclassified service', () => {
    expect(evaluate(formerMember(), { accessRule: null }).reasonCodes)
      .toContain('SERVICE_POLICY_UNCLASSIFIED');
  });

  it('does not treat staff-only classification as member entitlement', () => {
    expect(evaluate(formerMember(), { accessRule: 'STAFF_ONLY' }).reasonCodes)
      .toContain('STAFF_PERMISSION_REQUIRED');
  });

  it('allows a lapsed member after configured delay and within the configured window', () => {
    const decision = evaluate(formerMember());
    expect(decision.eligible).toBe(true);
    expect(decision.policyVersion).toBe('org-policy-v3');
    expect(decision.priorMembershipEndedAt).toEqual(new Date('2026-10-01T00:00:00.000Z'));
  });

  it('denies access before the configured delay has elapsed', () => {
    const decision = evaluate(formerMember(), {
      evaluatedAt: new Date('2026-10-05T00:00:00.000Z'),
    });
    expect(decision.reasonCodes).toContain('MEMBERSHIP_LAPSE_DELAY_NOT_ELAPSED');
  });

  it('denies access at the exclusive end of the configured window', () => {
    const decision = evaluate(formerMember(), {
      evaluatedAt: new Date('2026-12-07T00:00:00.000Z'),
    });
    expect(decision.reasonCodes).toContain('LIMITED_ACCESS_WINDOW_EXPIRED');
  });

  it('supports an explicitly unlimited former-member window', () => {
    const decision = evaluate(formerMember(), {
      configuration: { ...config, limitedWindowMs: null },
    });
    expect(decision.eligible).toBe(true);
  });

  it('denies services not explicitly included by the organization policy', () => {
    const decision = evaluate(formerMember(), {
      serviceCode: 'SECRETARIAT_CASE_FILE',
    });
    expect(decision.reasonCodes).toContain('SERVICE_NOT_INCLUDED_IN_LIMITED_ACCESS');
  });

  it('applies an explicitly configured category restriction', () => {
    const decision = evaluate(formerMember({ category: 'ALUMNI' }), {
      configuration: { ...config, allowedCategories: ['STUDENT'] },
    });
    expect(decision.reasonCodes).toContain('MEMBER_CATEGORY_NOT_INCLUDED');
  });

  it('denies suspended or archived members', () => {
    expect(evaluate(formerMember({ status: 'SUSPENDED' })).eligible).toBe(false);
    expect(evaluate(formerMember({ status: 'ARCHIVED' })).eligible).toBe(false);
  });

  it('requires an active linked account and completed activation', () => {
    expect(evaluate(formerMember({ userStatus: 'INACTIVE' })).reasonCodes)
      .toContain('MEMBER_ACCOUNT_NOT_ACTIVE');
    expect(evaluate(formerMember({ activationStatus: 'PENDING' })).reasonCodes)
      .toContain('MEMBER_NOT_ACTIVATED');
  });

  it('does not grant former-member access when a current period is active', () => {
    const decision = evaluate(formerMember({
      membershipPeriods: [
        ...formerMember().membershipPeriods,
        {
          status: 'ACTIVE',
          startsAt: new Date('2026-09-01T00:00:00.000Z'),
          endsAt: new Date('2027-09-01T00:00:00.000Z'),
        },
      ],
    }));
    expect(decision.reasonCodes).toContain('CURRENT_MEMBERSHIP_REQUIRED');
  });

  it('fails closed for invalid configuration', () => {
    const decision = evaluate(formerMember(), {
      configuration: { ...config, delayAfterExpiryMs: -1 },
    });
    expect(decision.reasonCodes).toContain('INVALID_ACCESS_CONFIGURATION');
  });

  it('uses the shared active-membership evaluator for current-member services', () => {
    const currentMember = formerMember({
      status: 'ACTIVE',
      membershipPeriods: [{
        status: 'ACTIVE',
        startsAt: new Date('2026-09-01T00:00:00.000Z'),
        endsAt: new Date('2027-09-01T00:00:00.000Z'),
      }],
    });
    const decision = evaluate(currentMember, { accessRule: 'CURRENT_MEMBER' });
    expect(decision.eligible).toBe(true);
    expect(decision.reasonCodes).toContain('ACCESS_GRANTED_CURRENT_MEMBER');
  });

  it('rejects a member snapshot from another organization', () => {
    const decision = evaluate(formerMember({ organizationId: 'org-2' }));
    expect(decision.reasonCodes).toContain('ORGANIZATION_MISMATCH');
  });


  it('does not infer lapse from an ACTIVE member with no current active period', () => {
    const decision = evaluate(formerMember({ status: 'ACTIVE' }));
    expect(decision.reasonCodes).toContain('MEMBERSHIP_NOT_LAPSED');
  });

  it('does not grant former-member access while a future period is pending', () => {
    const decision = evaluate(formerMember({
      membershipPeriods: [
        ...formerMember().membershipPeriods,
        {
          status: 'PENDING',
          startsAt: new Date('2027-01-01T00:00:00.000Z'),
          endsAt: new Date('2028-01-01T00:00:00.000Z'),
        },
      ],
    }));
    expect(decision.reasonCodes).toContain('FUTURE_MEMBERSHIP_PERIOD_EXISTS');
  });

  it('fails closed when historical membership periods overlap', () => {
    const decision = evaluate(formerMember({
      membershipPeriods: [
        {
          status: 'EXPIRED',
          startsAt: new Date('2025-09-01T00:00:00.000Z'),
          endsAt: new Date('2026-06-01T00:00:00.000Z'),
        },
        {
          status: 'EXPIRED',
          startsAt: new Date('2026-05-01T00:00:00.000Z'),
          endsAt: new Date('2026-10-01T00:00:00.000Z'),
        },
      ],
    }));
    expect(decision.reasonCodes).toContain('SOURCE_DATA_INCONSISTENT');
  });

});
