# AI-02 — Shared Membership Period Service Design

**Status:** Design proposal only; not a frozen API or runtime implementation  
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

## 4. Timezone requirement — Project Owner decision recorded

**Decision: The organization timezone is configurable.** The Project Owner confirmed this on 2026-12-04. It must not be hardcoded to `Africa/Nairobi`, the Node.js host timezone, or another deployment-specific default.

- The authoritative source must be an organization-level setting containing a valid IANA timezone identifier (for example, `Africa/Nairobi`).
- AI-01 must confirm the shared organization-settings contract, field name, retrieval mechanism, validation convention, and default/bootstrap behavior before implementation.
- The organization timezone setting must be managed through the platform's approved settings/permissions path; AI-02 must not introduce a separate competing timezone setting.
- Until AI-01 confirms the contract, AI-02 may complete the pure calculation design and tests using an explicit timezone argument, but must not wire callers to a guessed settings API.
- Missing or invalid configuration must fail explicitly and safely. Do not silently fall back to the server timezone or silently assume Nairobi.
- Persist instants consistently (normally UTC timestamps), but calculate calendar boundaries in the configured organization timezone. Use a timezone-aware library/runtime facility already approved by the backend architecture; do not add an unapproved dependency.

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

## 6. Lifecycle boundaries

The period calculator is not an activation service.

- Registration creates a PENDING period.
- Manual entry creates a PENDING period (D-01).
- Migration import creates a PENDING period.
- Account activation, member approval, financial settlement, and period activation remain separate decisions and state transitions.
- Expiry/renewal scheduling and reversal behavior require their own idempotent lifecycle design and must not be introduced as a side effect of date calculation.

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

## 9. Decisions still open

- **D-02:** Whether manual-entry account activation must precede membership approval.
- **D-03:** The authoritative action/protocol that activates a membership period.
- **D-04:** Whether imported members without an email/account receive a period and how later account linking works.
- **D-05:** Whether migration imports current-cycle periods only or historical periods too.
- **D-06:** The precise boundaries of any existing-member migration exception.
- **Integration dependency:** AI-01 confirmation of the shared organization-settings contract remains outstanding; this is an implementation dependency, not an open Project Owner choice about configurability.

No decision above is inferred from D-01.
