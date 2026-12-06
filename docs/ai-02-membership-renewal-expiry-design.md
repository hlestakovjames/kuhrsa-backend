# AI-02 — Membership Renewal and Expiry Lifecycle Design

**Status:** Design proposal; not a frozen contract  
**Owner:** AI-02 — Membership Management

## 1. Purpose and scope

Define a safe annual renewal and expiry lifecycle for ordinary KUHRSA memberships. This design covers membership-period dates, renewal eligibility, status transitions, idempotency, member access implications, and coordination with Finance.

It does not define payment processing, charge creation, receipts, refunds, or reconciliation (AI-03). It does not change shared authentication/authorization infrastructure (AI-01). It does not decide the unresolved D-02/D-03 activation sequence.

## 2. Approved business rules

- Membership cycle runs September through August.
- Renewal window opens July 1 and runs through late September.
- Annual membership fee is KSh 200, paid in one full payment; instalments are not permitted.
- Students are eligible for a maximum of four years, subject to verified student status and the approved membership rules.
- Alumni membership requires graduation confirmation.
- Expired ordinary members become inactive and have limited access.
- Super Admin membership does not expire and is exempt from ordinary membership-cycle expiry.
- A new member remains pending until required verification and full initial charges are satisfied.
- Membership status and user-account status are distinct concepts.

## 3. Period model

Use the shared period-service proposal:

- Membership year label: `YYYY/YYYY+1`.
- Start: September 1 at 00:00 in the organization's approved timezone.
- End: September 1 of the following year at 00:00 in the same timezone.
- Interval: `startsAt <= now < endsAt`.
- A period is initially created as `PENDING`.
- A period becomes `ACTIVE` only through the owner-approved activation protocol.
- A period becomes `EXPIRED` when its end boundary is reached and the expiry transition is committed.
- A period must never be extended by editing its historical boundaries; renewal creates a distinct period for the next membership year.

The schema's unique `(memberId, membershipYear)` constraint remains the protection against duplicate periods.

## 4. Renewal window and states

The renewal window is a business eligibility window, not proof of payment or activation.

Suggested member-facing states (presentation concepts, not new database enum values):

- `NOT_OPEN`: before July 1 of the cycle's renewal year.
- `OPEN`: July 1 through the configured late-September closing boundary.
- `CLOSED`: after the configured closing boundary.

The phrase “late September” needs an exact Project Owner-approved closing date and local time before implementation. Do not guess a September 30/other deadline in code.

During the renewal window:
1. Determine the member's next eligible membership year.
2. Ask AI-03/Finance for the authoritative annual renewal charge and payment status.
3. Do not mark the next period active merely because checkout started, a payment callback arrived, or a member uploaded proof.
4. Require full settlement of the annual fee (KSh 200 under the current approved fee policy), with no partial-payment activation.
5. Run the approved membership eligibility checks, including category and any applicable student/alumni verification.
6. Finalize period activation only through the cross-service protocol approved by the Project Owner and AI-01/AI-03.

## 5. Expiry behavior

At the exclusive `endsAt` boundary of an active period:

- The period is eligible to transition to `EXPIRED`.
- The member's ordinary membership access must be restricted according to the shared authorization policy.
- Account identity and login credentials should not be deleted or automatically disabled solely because the membership period expired.
- Historical member records, financial records, governance history, and audit records must remain intact.
- A later fully settled renewal may restore active membership through the approved activation protocol.
- Super Admin exemption must be evaluated from the authoritative system-owner/super-admin designation, not from an ordinary membership period.

Whether a member's top-level `Member.status` changes to `INACTIVE` or access is restricted through an effective-membership evaluator is a shared-platform design decision. Avoid duplicating or conflicting with AI-01 authorization rules.

## 6. Idempotent scheduled processing

Any scheduled renewal reminders or expiry processing must be safe under duplicate execution, retries, delayed jobs, and concurrent workers.

Requirements:

1. Use a stable period ID and transition key (for example, period ID + target status + effective boundary).
2. Perform conditional state transitions inside a database transaction.
3. Only one worker may successfully apply a given transition.
4. Record an audit event for each successful transition, including effective boundary and processing timestamp.
5. Do not emit duplicate member notifications for the same logical transition; use an idempotency key/outbox contract confirmed by AI-01.
6. A failed notification must not roll back a valid period transition.
7. Re-running the job must not create duplicate periods, audit events, or notifications.
8. Never silently reactivate a period because Finance later reports a reversal; invoke the approved reassessment workflow.

## 7. Finance integration boundaries

AI-03 remains authoritative for:
- Annual renewal fee schedule and charge amount.
- Charge creation and idempotency.
- Payment-provider transactions and manual Paybill reconciliation.
- Settlement, refunds, reversals, receipts, and financial adjustments.

AI-02 remains authoritative for:
- Membership eligibility.
- Member identity and verification state.
- Membership-period creation and lifecycle state.
- Applying activation/expiry transitions after the agreed cross-service authorization.
- Member access eligibility facts exposed to shared authorization.

A Finance payment event is evidence to query/confirm authoritative settlement, not a direct instruction to set a member or period ACTIVE.

## 8. Edge cases and required handling

- **Renewal paid before September 1:** record settlement against the next membership year; do not prematurely replace the current active period.
- **Renewal paid after September 1:** allow renewal only under the approved grace/late-renewal policy; do not infer a grace period from “late September”.
- **No renewal by expiry:** expire the period and apply limited-access policy; preserve the account.
- **Duplicate payment/event:** Finance idempotency and AI-02 event deduplication prevent duplicate periods or activation.
- **Payment reversal after activation:** reassess through the approved reversal workflow; no silent automatic deactivation.
- **Student exceeds four-year entitlement:** block renewal pending authoritative eligibility review; do not infer entitlement solely from current year-of-study field.
- **Alumni without confirmed graduation:** do not approve alumni renewal solely because a graduation year is present.
- **Super Admin:** bypass ordinary expiry processing while preserving auditability.
- **Missing next period:** renewal job may create it only through a controlled idempotent workflow; no duplicate period if retried.
- **Timezone boundary:** all calculations use the approved organization timezone and half-open period boundaries.

## 9. Required tests

- Renewal-window opening at July 1 local midnight.
- Renewal-window closing at the exact owner-approved late-September boundary.
- Current period remains active while next period is pending.
- Fully settled renewal can proceed to approved activation; partial settlement cannot.
- Expiry occurs exactly at the exclusive period end.
- Duplicate/concurrent expiry jobs produce one state transition.
- Failed notification does not roll back expiry.
- Account identity remains available while membership access is restricted.
- Super Admin is excluded from ordinary expiry.
- Student four-year eligibility and alumni graduation confirmation are revalidated.
- Payment reversal triggers reassessment and audit, not silent automatic deactivation.
- All dates behave correctly across UTC/local timezone boundaries.

## 10. Owner and cross-team decisions required

- Exact late-September renewal deadline (date, time, timezone).
- Whether late renewal is allowed after September 1 and under what conditions.
- Whether expiry changes `Member.status` or is enforced via an effective-membership access evaluator.
- Exact renewal reminder schedule and delivery ownership.
- Confirmation of organization timezone configuration from AI-01/Project Owner.
- Approved activation and reversal protocol with AI-01/AI-03.
- Treatment of a member who pays the next year's renewal before the renewal window opens.

No unresolved decision is assumed by this design.
