import {
  EligibilityMemberSnapshot,
  evaluateMembershipEligibility,
} from './membership-eligibility';

const now = new Date('2026-12-04T10:00:00.000Z');

function validStudent(
  overrides: Partial<EligibilityMemberSnapshot> = {},
): EligibilityMemberSnapshot {
  return {
    organizationId: 'org-1',
    category: 'STUDENT',
    status: 'ACTIVE',
    activationStatus: 'COMPLETED',
    userStatus: 'ACTIVE',
    studentEntitlement: 'VERIFIED',
    graduationStatus: 'NOT_APPLICABLE',
    disciplinaryStatus: 'CLEAR',
    hasOutstandingDebt: false,
    hasOutstandingMembershipBalance: false,
    membershipPeriods: [
      {
        status: 'ACTIVE',
        startsAt: new Date('2026-09-01T00:00:00.000Z'),
        endsAt: new Date('2027-09-01T00:00:00.000Z'),
      },
    ],
    ...overrides,
  };
}

function evaluate(
  member: EligibilityMemberSnapshot | null,
  purpose: 'ACTIVE_MEMBERSHIP' | 'MEMBER_SERVICE' | 'VOTE' | 'ELECTIVE_CANDIDACY' | 'APPOINTMENT' = 'ACTIVE_MEMBERSHIP',
  extra: { requiresActiveUser?: boolean; positionSelectionMethod?: 'ELECTIVE' | 'APPOINTED' } = {},
) {
  return evaluateMembershipEligibility({
    organizationId: 'org-1',
    member,
    purpose,
    evaluatedAt: now,
    ...extra,
  });
}

describe('evaluateMembershipEligibility', () => {
  it('allows a verified active student with one current active period', () => {
    expect(evaluate(validStudent()).eligible).toBe(true);
  });

  it('requires an explicitly approved exemption for NOT_REQUIRED activation', () => {
    const member = validStudent({ activationStatus: 'NOT_REQUIRED' });
    expect(evaluate(member).reasonCodes).toContain('ACTIVATION_INCOMPLETE');
    expect(
      evaluate({ ...member, legacyActivationExemptionApproved: true }).eligible,
    ).toBe(true);
  });

  it('fails closed for a non-active member and inactive linked account when required', () => {
    const member = validStudent({ status: 'SUSPENDED', userStatus: 'LOCKED' });
    const decision = evaluate(member, 'MEMBER_SERVICE', { requiresActiveUser: true });
    expect(decision.reasonCodes).toEqual(
      expect.arrayContaining(['MEMBER_NOT_ACTIVE', 'USER_ACCOUNT_NOT_ACTIVE']),
    );
  });

  it('treats the membership period start as inclusive', () => {
    const member = validStudent({
      membershipPeriods: [{
        status: 'ACTIVE',
        startsAt: now,
        endsAt: new Date('2027-09-01T00:00:00.000Z'),
      }],
    });
    expect(evaluate(member).eligible).toBe(true);
  });

  it('treats the membership period end as exclusive', () => {
    const member = validStudent({
      membershipPeriods: [{
        status: 'ACTIVE',
        startsAt: new Date('2026-09-01T00:00:00.000Z'),
        endsAt: now,
      }],
    });
    expect(evaluate(member).reasonCodes).toContain('MEMBERSHIP_PERIOD_EXPIRED');
  });

  it('does not treat a pending period as active', () => {
    const member = validStudent({
      membershipPeriods: [{
        status: 'PENDING',
        startsAt: new Date('2026-09-01T00:00:00.000Z'),
        endsAt: new Date('2027-09-01T00:00:00.000Z'),
      }],
    });
    expect(evaluate(member).reasonCodes).toContain('MEMBERSHIP_PERIOD_PENDING');
  });

  it('fails closed when active periods overlap', () => {
    const member = validStudent({
      membershipPeriods: [
        {
          status: 'ACTIVE',
          startsAt: new Date('2026-09-01T00:00:00.000Z'),
          endsAt: new Date('2027-09-01T00:00:00.000Z'),
        },
        {
          status: 'ACTIVE',
          startsAt: new Date('2026-12-01T00:00:00.000Z'),
          endsAt: new Date('2027-12-01T00:00:00.000Z'),
        },
      ],
    });
    expect(evaluate(member).reasonCodes).toContain('MEMBERSHIP_PERIOD_CONFLICT');
  });

  it('allows only students to vote', () => {
    const alumni = validStudent({
      category: 'ALUMNI',
      graduationStatus: 'CONFIRMED',
      studentEntitlement: 'NOT_APPLICABLE',
    });
    expect(evaluate(alumni, 'VOTE').reasonCodes).toContain('CATEGORY_NOT_ELIGIBLE');
    expect(evaluate(validStudent(), 'VOTE').eligible).toBe(true);
  });

  it('does not treat an unverified student duration as eligible for active membership', () => {
    const member = validStudent({ studentEntitlement: 'UNVERIFIED' });
    expect(evaluate(member).reasonCodes).toContain('STUDENT_DURATION_UNVERIFIED');
  });

  it('requires verified four-year student entitlement for voting and candidacy', () => {
    const member = validStudent({ studentEntitlement: 'UNVERIFIED' });
    expect(evaluate(member, 'VOTE').reasonCodes).toContain('STUDENT_DURATION_UNVERIFIED');
    expect(
      evaluate(member, 'ELECTIVE_CANDIDACY', { positionSelectionMethod: 'ELECTIVE' })
        .reasonCodes,
    ).toContain('STUDENT_DURATION_UNVERIFIED');
  });

  it('rejects elective candidates with outstanding debt and voters with membership balances', () => {
    expect(evaluate(validStudent({ hasOutstandingDebt: true }), 'ELECTIVE_CANDIDACY', { positionSelectionMethod: 'ELECTIVE' }).reasonCodes).toContain('OUTSTANDING_DEBT');
    expect(evaluate(validStudent({ hasOutstandingMembershipBalance: true }), 'VOTE').reasonCodes).toContain('MEMBERSHIP_BALANCE_OUTSTANDING');
    expect(evaluate(validStudent({ hasOutstandingDebt: true }), 'VOTE').eligible).toBe(true);
  });

  it('rejects elective candidates with a disciplinary case or sanction', () => {
    expect(evaluate(validStudent({ disciplinaryStatus: 'UNDER_REVIEW' }), 'ELECTIVE_CANDIDACY', { positionSelectionMethod: 'ELECTIVE' }).reasonCodes).toContain('DISCIPLINARY_CASE_PRESENT');
    expect(evaluate(validStudent({ disciplinaryStatus: 'SANCTIONED' }), 'ELECTIVE_CANDIDACY', { positionSelectionMethod: 'ELECTIVE' }).reasonCodes).toContain('DISCIPLINARY_CASE_PRESENT');
    expect(evaluate(validStudent({ disciplinaryStatus: 'UNDER_REVIEW' }), 'VOTE').eligible).toBe(true);
  });

  it('rejects non-elective positions from elective candidacy', () => {
    expect(
      evaluate(validStudent(), 'ELECTIVE_CANDIDACY', { positionSelectionMethod: 'APPOINTED' })
        .reasonCodes,
    ).toContain('CATEGORY_NOT_ELIGIBLE');
  });

  it('fails closed when selection method is undefined', () => {
    expect(
      evaluate(validStudent(), 'ELECTIVE_CANDIDACY').reasonCodes,
    ).toContain('POSITION_SELECTION_METHOD_UNDEFINED');
  });

  it('does not invent appointment eligibility rules', () => {
    expect(evaluate(validStudent(), 'APPOINTMENT').reasonCodes).toContain(
      'POLICY_REVIEW_REQUIRED',
    );
  });

  it('requires confirmed graduation for alumni membership', () => {
    const alumni = validStudent({
      category: 'ALUMNI',
      studentEntitlement: 'NOT_APPLICABLE',
      graduationStatus: 'UNCONFIRMED',
    });
    expect(evaluate(alumni).reasonCodes).toContain('ALUMNI_GRADUATION_UNCONFIRMED');
  });

  it('keeps candidacy-only debt and disciplinary checks out of ordinary membership eligibility', () => {
    expect(evaluate(validStudent({ hasOutstandingDebt: true, disciplinaryStatus: 'UNDER_REVIEW' }), 'ACTIVE_MEMBERSHIP').eligible).toBe(true);
  });

  it('rejects a member from another organization', () => {
    expect(
      evaluate(validStudent({ organizationId: 'org-2' })).reasonCodes,
    ).toContain('ORGANIZATION_MISMATCH');
  });

  it('rejects missing members', () => {
    expect(evaluate(null).reasonCodes).toContain('MEMBER_NOT_FOUND');
  });

  it('rejects invalid evaluation timestamps', () => {
    const decision = evaluateMembershipEligibility({
      organizationId: 'org-1',
      member: validStudent(),
      purpose: 'ACTIVE_MEMBERSHIP',
      evaluatedAt: new Date('invalid'),
    });
    expect(decision.eligible).toBe(false);
    expect(decision.reasonCodes).toContain('SOURCE_DATA_INCONSISTENT');
  });
});
