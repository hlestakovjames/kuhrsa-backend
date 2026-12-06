# AI-02 — Shared Membership Period Service Design

**Status:** Design proposal updated after AI-01 timekeeping proposal; lifecycle policy decisions remain open  
**Owner:** AI-02 — Membership Management  
**Branch:** `ai-02/b0-membership-lifecycle-foundation`

## 1. Purpose

Provide one deterministic source for calculating membership-cycle boundaries and membership-year identifiers across public registration, manual administrative creation, and migration imports. The service must not activate a member, approve a member, settle a charge, or decide financial eligibility.

## 2. Existing source observations

- Public registration in `AuthService` creates a pending September–August `MembershipPeriod`.
- Migration import in `MigrationsService` creates a pending September–August period through a private `getMembershipDates()` helper.
- Manual administrative creation now creates a pending September–August period through a private helper in `MembersService` (D-01 approved).
- The helpers use JavaScript local-time `Date` constructors. Results can therefore depend on the runtime host timezone.
- Existing date ranges end at 23:59:59.999 on 31 August. This encodes an inclusive end boundary and relies on millisecond precision.
- The schema stores `startsAt`, `endsAt`, and a unique `membershipYear` per member. It does not itself define the organization's timezone.

## 3. Proposed calendar rule

The approved business cycle is September through August:

- Cycle start: September 1 at 00:00:00 in the organization's configured timezone.
- Cycle end: September 1 of the following year at 00:00:00 in the same timezone.
- Membership year label: `YYYY/YYYY+1`, using the year in which the cycle starts.
- Use a half-open interval: `startsAt <= instant < endsAt`.

For example, the 2026/2027 cycle is [2026-09-01 00:00, 2027-09-01 00:00) in the organization's configured timezone. This includes all of August 31 without inventing a final millisecond and avoids precision differences between databases and application runtimes.

## 4. Timezone requirement — AI-01 proposal and shared-platform dependency

AI-01 has proposed `Africa/Nairobi` (UTC+03:00) as KUHRSA's institutional timezone and UTC as the authoritative backend/database timestamp standard. AI-02 accepts this as the proposed institutional calendar basis for membership calculations. The earlier Project Owner requirement that the organization timezone be configurable remains relevant: `Africa/Nairobi` should be the institutional bootstrap/default value, while any later change must use the platform's authorized organization-settings path and must not create a second timezone source.

- AI-01 owns the shared timekeeping conventions and organization-settings contract; AI-02 owns membership lifecycle policy and cycle calculations.
- AI-01 must confirm the canonical organization timezone field/key, authoritative read API/service, IANA validation convention, bootstrap/default behavior, permissions for changes, and behavior when the setting is missing or invalid.
- Persist timestamps as UTC instants. Convert to `Africa/Nairobi` (or the authoritative configured institutional timezone) only when interpreting institutional calendar dates and boundaries. A member's device/browser timezone must never determine membership eligibility, commencement, expiry, renewal or grace calculations.
- Missing or invalid institutional timezone configuration must fail explicitly and safely. Do not fall back to the server timezone or a browser timezone.
- AI-02 may implement and test the pure calculator with an explicit timezone argument, but must not wire callers to a guessed settings API or introduce a competing organization setting.
- AI-01 should confirm the approved clock source, UTC serialization/precision conventions, and scheduler/worker timestamp conventions so all modules evaluate the same instant.

## 5. Proposed service contract

Conceptual interface only:

```ts
interface MembershipCycle {
  membershipYear: string;
  startsAt: Date; // inclusive instant
  endsAt: Date;   // exclusive instant
}

getMembershipCycle(asOf: Date, organizationTimeZone: string): MembershipCycle;
```

Requirements:

1. Pure deterministic calculation for the same instant and timezone.
2. Reject invalid dates and invalid/unsupported timezone identifiers.
3. Use the organization's local calendar year to select the cycle:
   - local month September–December: start year is local year;
   - local month January–August: start year is local year minus one.
4. Return the half-open boundary pair and stable year label.
5. Do not perform database writes, status transitions, payment checks, or notifications.
6. Callers create a `PENDING` period inside their existing member-creation transaction.
7. Existing unique constraint `(memberId, membershipYear)` remains the duplicate-cycle protection; callers should handle a uniqueness conflict as a safe retry/conflict, not create a second period.

## 6. Membership lifecycle timeline — policy proposal

The period calculator is not an activation service. The following separates the existing institutional cycle rule from policy items that still require Project Owner confirmation.

### 6.1 Commencement and expiry

- Membership uses a fixed institutional annual cycle, not an anniversary-based 12-month duration.
- A cycle commences at 00:00:00 on September 1 in the institutional timezone and ends at 00:00:00 on September 1 of the following year.
- The start instant is inclusive and the end instant is exclusive. Thus all of August 31 is within the cycle; no artificial `23:59:59.999` end timestamp is required.
- The cycle boundary describes the membership period, not the time the member gains active privileges. A PENDING member/period remains non-active until account/email verification, member eligibility and approval requirements, full applicable Finance settlement, and Finance-backed final activation authorization have succeeded.
- AI-02 performs the actual member/period activation in its transaction only after the approved Finance authorization. Finance does not directly change membership status.

### 6.2 Renewal window and expiry

- Existing Project Owner policy specifies renewal eligibility from July 1 through late September. The exact final date/time and whether renewal can complete after September 1 while retaining the same cycle require confirmation.
- The next cycle is a new September–August period. A renewal must not silently extend an old period by 12 months from its payment date.
- At the exclusive end boundary, the prior period is no longer current. The member's effective status must be derived from the authoritative period/status records and applicable approved grace policy, not a client clock.
- No grace period duration or privileges are assumed in this design. The Project Owner must decide whether grace exists, its exact end boundary, which features remain available, and whether payment during grace restores the same cycle or starts a later cycle.

### 6.3 Delayed settlement and activation commencement

- If settlement and Finance final authorization complete after September 1, the system must not activate the member before that authorization instant.
- Two possible policies need a Project Owner decision: (A) activate for the remaining portion of the current institutional cycle, or (B) defer commencement to the next institutional cycle. The system must not silently backdate active access to September 1 merely because the cycle record starts then.
- If the Project Owner chooses a retroactive effective membership date for accounting/tenure purposes, that date must remain distinct from `activatedAt`/the instant privileges were granted and must never imply access before authorization.
- Finance settlement time, Finance authorization time, and AI-02 activation time must be retained as separate auditable UTC instants.

### 6.4 Status transitions and reminders

- Registration, manual entry and migration create PENDING periods; period creation does not confer active status.
- Expiry, renewal eligibility, grace, and reminder eligibility are evaluated against the institutional timezone and authoritative UTC clock.
- Lifecycle jobs must be idempotent, retry-safe, and auditable; they must not activate members based solely on elapsed time or a reminder delivery.
- Reminder offsets, channels, recipient eligibility, retry policy, and whether reminders are sent before renewal opens, during the window, and after expiry remain to be approved. AI-02 defines the membership events/eligibility; the shared Notifications owner handles delivery according to its contract.
- Settlement reversals trigger reassessment and audit; they do not automatically deactivate an already-active member unless an approved policy explicitly requires it.

### 6.5 Existing source paths

- Public registration creates a PENDING period.
- Manual entry creates a PENDING period (D-01).
- Migration import creates a PENDING period.
- Account activation, member approval, financial settlement, and period activation remain separate decisions and state transitions.

## 7. Required test matrix

| Case | Expected cycle |
|---|---|
| August 31 immediately before local midnight | Previous September–August cycle |
| September 1 at local midnight | New cycle |
| September 1 one instant before local midnight | Previous cycle |
| December 31 | Cycle beginning that calendar year |
| January 1 | Cycle beginning previous calendar year |
| February 29 in a leap year | Same January–August cycle |
| Same instant evaluated in two timezones near local midnight | Cycle may differ according to each local calendar date |
| Invalid timezone | Explicit validation error |
| Invalid date | Explicit validation error |
| Repeated member/year creation | Unique constraint prevents duplicate period |

Also test UTC conversion around local midnight to ensure the persisted instants correspond exactly to local September 1 boundaries.

## 8. Safe implementation sequence

1. **Completed:** Project Owner confirmed that the organization timezone is configurable (2026-12-04).
2. AI-01 confirms the organization-settings source, field name, access pattern, validation, bootstrap default, and shared date/time conventions.
3. AI-02 implements the pure calculator and focused unit tests with an explicit timezone argument; no guessed settings dependency.
4. AI-02 migrates registration, manual-entry, and migration-import callers to the shared calculator, resolving the organization timezone through the AI-01-confirmed settings contract and preserving their existing transactional creation behavior.
5. Add integration tests proving all three sources create exactly one PENDING period with the same calculated cycle for the configured timezone.
6. Run backend tests and CI; report results without claiming unexecuted checks.
7. Keep expiry/renewal automation, Finance settlement, and activation sequencing out of this change.

## 9. Additional requirements requested from AI-01

Before membership timeline integration is finalized, AI-02 needs AI-01 to confirm:

1. Canonical organization timezone setting key/field, authoritative retrieval service/API, IANA validation rules, bootstrap default (`Africa/Nairobi` proposed), authorized change path, and missing/invalid-config behavior.
2. UTC timestamp contract: accepted input/output format, precision, database storage convention, clock source, and whether all services/workers use the same trusted time abstraction.
3. Scheduler/worker contract: authoritative `now` source, timezone-aware scheduling, retry/idempotency conventions, and how missed/delayed jobs are recovered without changing historical effective dates.
4. Organization-timezone change policy: whether changes are prohibited after launch or apply prospectively only; historical membership periods and already-issued reminders must not be silently recalculated.
5. Shared event/audit conventions for membership cycle opened, renewal window opened/closing, period expiry, grace start/end (if approved), and activation/reversal lifecycle events.
6. Notification delivery contract and ownership boundary, including template/configuration ownership and delivery result events; AI-02 will determine who is eligible and when, not implement a parallel notification pipeline.

## 10. Decisions still open

- **Project Owner:** Confirm the exact end of the July–September renewal window.
- **Project Owner:** Decide whether a grace period exists, its duration, its access restrictions, and whether renewal during grace restores the same period.
- **Project Owner:** Decide whether late settlement after September 1 activates for the remaining cycle or defers to the next cycle. No retroactive access is allowed before actual activation authorization.
- **Project Owner:** Approve reminder offsets and channels, including pre-renewal, renewal-window and post-expiry reminders.
- **AI-01:** Confirm the technical requirements listed in Section 9; AI-01's proposed institutional timezone and UTC standard are accepted as the design direction, but the shared settings/timekeeping integration contract is still needed.

Previously approved D-01 through D-06 decisions remain unchanged. This document does not authorize a grace period, fee waiver, automatic activation, or retroactive access.
