# AI-02 D-03 — Membership Period Activation Authority

**Status:** APPROVED by Project Owner on 2026-12-04; implementation pending shared-contract dependencies  
**Owner:** AI-02 — Membership Management  
**Branch:** `ai-02/b0-membership-lifecycle-foundation`

## 1. Question

What exact action and preconditions cause a `MembershipPeriod` to transition from `PENDING` to `ACTIVE`?

This decision is separate from account activation, email verification, member approval, financial settlement, and the calendar calculation of the period.

## 2. Source-verified current state

- Public registration in `AuthService` creates a pending User, pending Member and pending MembershipPeriod.
- Manual administrative creation now creates a pending MembershipPeriod (D-01 approved).
- Migration import creates a pending MembershipPeriod.
- Manual account activation sets the User active and Member.activationStatus completed, but does not activate the Member or MembershipPeriod.
- The administrative approval/status path changes the Member status. It does not currently update MembershipPeriod status.
- The schema provides `MembershipPeriod.status` values `PENDING`, `ACTIVE`, `EXPIRED`, `CANCELLED`, plus `activatedAt`.
- AI-03 owns fee schedules, charges, payment settlement and the financial authorization result. AI-02 owns membership status and period status.
- The Finance activation authorization protocol remains subject to AI-01/AI-03 agreement and must not be replaced by a local payment-summary check.

## 3. Recommended rule

A period becomes ACTIVE only as part of a single AI-02-controlled final membership activation/finalization transaction, after all required gates have succeeded.

Required gates:

1. Member identity/registration verification and category-specific eligibility are complete.
2. The linked account is active where the membership workflow requires an account.
3. The approved account activation process is complete.
4. Email verification is complete where required by the approved source-specific policy. For manual-entry members this is explicitly required by D-02.
5. An authorized administrator has approved the membership where administrative approval is required.
6. The target period is the correct current membership cycle, is PENDING, and its boundaries are valid for the organization's configured timezone.
7. Finance has finalized the agreed authorization proving all required initial charges are fully settled; AI-02 validates the authorization reference and binding rather than calculating balances.
8. No blocking eligibility, duplicate-period, or conflicting-active-period condition exists.

On success, in one database transaction AI-02:
- conditionally changes Member.status to ACTIVE;
- conditionally changes the target MembershipPeriod.status to ACTIVE and sets activatedAt;
- records the activation/authorization correlation and audit evidence using the approved schema/contract;
- ensures retries are idempotent and concurrent activation attempts cannot activate competing periods.

The transaction must revalidate current local states and use conditional updates/locking as supported by the agreed database pattern. Notifications occur after commit and cannot be the source of activation truth.

## 4. Separation of authorities

- AI-02 decides whether membership requirements are satisfied and performs the Member/period state transition.
- AI-03 decides whether the required financial obligations are settled and supplies the authoritative Finance authorization.
- AI-01 supplies shared authentication, service-to-service trust, audit, organization-settings, and event conventions.
- Administrative approval is an approval input; it is not itself proof of payment or a substitute for the final activation transaction.
- Account password creation is not email verification. Email delivery is not proof that a link was verified.
- A pending or failed Finance authorization leaves the period PENDING.

## 5. Reversal, expiry and exception handling

- A Finance settlement reversal after activation must trigger the agreed reassessment/review path; do not automatically deactivate the account or period without a separately approved policy.
- A period must not be activated before its start instant. The finalizer should reject or defer activation until the cycle is in effect, unless the Project Owner explicitly approves advance activation semantics.
- Expiry is a separate scheduled/idempotent lifecycle transition at the exclusive `endsAt` boundary; it is not part of this activation decision.
- No waiver, manual payment override, migration bypass, or missing-account exception is implied.
- A retry after timeout must recover the same activation intent/authorization and produce one terminal outcome.

## 6. Approved Project Owner decision (2026-12-04)

**D-03 approved policy:** A MembershipPeriod becomes ACTIVE only when AI-02 performs the final audited activation transaction after account/identity eligibility, required email verification, administrative approval (where applicable), and Finance's finalized activation authorization have all succeeded. The same transaction activates Member.status and MembershipPeriod.status. Administrative approval alone never activates the period.

**Advance-activation rule approved:** activation must wait until the period's `startsAt` instant. A future period must remain PENDING.

## 7. Implementation dependencies

- AI-01: confirm shared Auth/email-verification state and Finance internal-service authentication, audit and event contracts.
- AI-03: finalize the Finance activation authorization protocol and reversal/recovery behavior.
- Project Owner: D-03 and the no-advance-activation rule are approved.
- AI-01/AI-03: complete shared verification, service-authentication and Finance authorization contracts.
- AI-02: implement the finalizer, transactional guards, audit, idempotency and tests after those contracts are confirmed.

**Implementation status:** No runtime code, schema, API or data changes have been made for D-03. The current manual-entry approval path can still mark a Member ACTIVE without activating its MembershipPeriod; this remains a known enforcement gap until the approved finalization protocol and required shared contracts are implemented. Do not treat the current path as production-ready.
