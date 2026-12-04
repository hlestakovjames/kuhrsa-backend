# AI-02 B0 Membership Eligibility and Period Lifecycle Audit

Date: 2026-12-04
Branch: `ai-02/b0-membership-lifecycle-foundation`

## Scope

Read-only source audit of membership category validation, member creation, membership-period creation and the available lifecycle operations. No schema migration, production database access or record changes were performed.

## Confirmed source behavior

### 1. Public registration category validation

In `AuthService.register()`:

- Students must supply `yearOfStudy` from 1 through 4.
- Alumni must supply a `graduationYear` between 1900 and the current calendar year.
- Lecturer-specific staff identification is validated separately.
- The Member record stores the supplied student year or alumni graduation year.
- The public registration path creates a pending September–August MembershipPeriod, with a unique member/year constraint.

The current alumni check validates the year value only. It does not establish that the person has graduated or that graduation has been confirmed by an authorized source/person.

The student check validates the year at registration only. The inspected logic does not establish elapsed study duration or enforce a maximum four-year membership entitlement over subsequent academic years.

### 2. Membership-period calculation

Public registration computes the current membership cycle as September through August:

- Starts: September 1 at 00:00 local server time.
- Ends: August 31 at 23:59:59.999 local server time.
- Membership year label: `YYYY/YYYY+1`.

The implementation uses JavaScript local-time Date constructors. Deployment timezone must be confirmed before treating these boundaries as organization-local Kenya time in production. A future implementation should use an explicit organization timezone and unambiguous persisted instants.

### 3. Administrative member creation differs

The inspected `MembersService.create()` path creates the Member and linked User and, for non-registration sources, may create a legacy activation token. The inspected transaction does not create a MembershipPeriod.

This is a lifecycle consistency gap to assess before relying on administrative/manual entry for new active membership records. Do not repair existing records with a bulk job or create periods automatically until the intended administrative approval/import semantics and Finance integration are agreed.

### 4. Renewal and expiry

The inspected Member schema supports MembershipPeriod statuses `PENDING`, `ACTIVE`, `EXPIRED`, and `CANCELLED`, with a unique `(memberId, membershipYear)` constraint.

The inspected membership service and public registration flow do not demonstrate an implemented annual renewal workflow, scheduled expiry transition, or automatic creation/activation of the next membership period. The existence of status fields and notification enum values is not proof that lifecycle automation exists.

The approved policy remains: membership cycle September–August; renewal window July 1 through late September; expired members become inactive with limited access. New-member activation and renewal payment handling remain subject to Finance's authoritative settlement integration.

## Requirements to preserve

- Only Students are eligible to vote and hold elective executive positions.
- Vice positions are non-elective.
- Students have a maximum four-year membership duration.
- Alumni eligibility requires graduation to be confirmed, not merely a plausible graduation-year value.
- Lecturers are a separate member category.
- Membership year runs September through August.
- Renewal window runs July 1 through late September.
- Expired membership has limited access; renewal/reactivation must restore the correct period only after applicable checks and full annual fee settlement.
- Annual membership fee is paid in one full payment; no instalments.
- Do not confuse an active login account with an active membership period.
- Do not change existing member records or historical periods without explicit owner approval and a reviewed migration/reconciliation plan.

## Findings requiring design before implementation

1. Define the authoritative graduation-confirmation evidence and who may confirm it; store confirmation state, actor, timestamp and evidence reference only after policy approval.
2. Define the exact four-year student entitlement calculation, including transfer/late admission, leave of absence, interruption, deferral, repeat years and transition from student to alumni.
3. Define how administrative creation and migration imports obtain a period: pending period, historical period, current period, or deferred Finance-backed activation.
4. Define a timezone-safe membership-cycle boundary and the scheduled expiry process, including idempotency, audit, notification and failure recovery.
5. Define renewal period creation and payment association with Finance; do not set a new period ACTIVE from a browser callback or unverified payment event.
6. Define treatment of a member who graduates during an active membership year and whether category conversion preserves existing period/history.

## Implementation recommendation

Treat the gaps as a lifecycle design increment, not a quick field patch. First agree the policy edge cases and Finance/AI-01 interfaces. Then add unit tests for date boundaries, four-year eligibility, alumni confirmation, manual/import period handling, expiry idempotency and renewal. Only after review should schema/API changes or migrations be proposed.

## Validation

This is a source-level audit based on the AI-02 branch. It is not a live runtime, production-data or deployment test. The preceding code/test head had a successful Backend CI run; the current audit documentation commit requires its own CI result.
