# AI-02 B0 Membership Lifecycle — Existing Source Baseline

**Branch:** `ai-02/b0-membership-lifecycle-foundation`  
**Baseline:** backend `main` at the time of inspection  
**Purpose:** record the existing membership persistence and workflow foundations before extending them.  
**Status:** source inspection and implementation preparation; no application code or database records changed by this document.

## 1. Existing records to preserve

The current Prisma schema already provides the core membership records:

| Existing model | Current purpose | B0 treatment |
|---|---|---|
| `Organization` | Tenant/organization ownership | Reuse; keep all member and activation operations organization-scoped. |
| `User` | Login identity and account status | Reuse; new public registrations remain `INACTIVE` until the approved activation workflow completes. |
| `Member` | Membership identity, category, member number, source and lifecycle status | Reuse; do not create a parallel member table. |
| `MemberActivation` | One-to-one hashed legacy activation token record | Preserve for existing manual-entry/migration activation flows. Do not repurpose as checkout challenge or activation authorization. |
| `MembershipPeriod` | Membership-year record with start/end dates and status | Reuse; retain unique `(memberId, membershipYear)` protection. |
| `AuditLog` | Organization-scoped actor/action/entity audit history | Extend for activation intent and lifecycle decisions without logging secrets or raw tokens. |
| `MemberNumberSequence` | Category-specific member-number sequencing | Preserve; do not regenerate existing member numbers. |

The current source also includes member-charge and payment relations. Financial records remain Finance-owned and must not be duplicated by Membership.

## 2. Existing registration behavior

Inspection of `src/auth/auth.service.ts` confirms that public registration currently:

1. Validates unique email, phone and category-specific identifiers.
2. Validates student year of study as 1–4 and requires an alumni graduation year.
3. Creates a user with `status = INACTIVE` and no password hash.
4. Creates a member with `status = PENDING`, `source = REGISTRATION` and `activationStatus = PENDING`.
5. Creates a pending September–August membership period.
6. Assigns the default MEMBER role.
7. Returns a pending-registration response.

It does not currently create Finance charges or activate the account. Alumni graduation confirmation is not represented by the inspected registration checks and requires a separately approved verification workflow.

## 3. Existing activation behavior

Inspection of `src/members/member-activation.controller.ts` and `src/members/members.service.ts` confirms:

- Public routes currently expose activation lookup, verification and token activation.
- Lookup and verification recognize registration, manual-entry and migration sources.
- Verification indicates payment is required for `REGISTRATION`.
- The legacy `activateByToken()` path excludes `REGISTRATION`, while allowing the existing manual/migration path.
- Manual-entry and migration activation must remain functional and must not be silently redirected into the new public registration-payment workflow.

B0 must introduce separate concepts for:
- checkout challenge (permission to initiate registration checkout); and
- activation intent/authorization (Finance-backed financial eligibility for AI-02 to perform activation).

The existing `MemberActivation` token record is not a substitute for either new concept.

## 4. Existing membership-period protection

The current schema has:
- `MembershipPeriodStatus`: `PENDING`, `ACTIVE`, `EXPIRED`, `CANCELLED`;
- membership year, start and end timestamps;
- `activatedAt`; and
- a unique constraint on `(memberId, membershipYear)`.

Activation implementation should use this existing uniqueness constraint and a transaction-safe idempotent update/create pattern. It must not create a second period for the same member and membership year.

## 5. Approved B0 business rules

- Registration fee: KSh 250, separate from annual membership fee.
- Annual membership fee: KSh 200, paid once in full.
- No instalment or partial-payment activation for these initial obligations.
- Both required Finance charges must be fully settled before initial activation.
- Finance is authoritative for charges, payments, allocations, receipts, waivers, refunds and reversals.
- AI-02 is authoritative for identity/registration verification, membership eligibility, account activation and membership-period status.
- Waivers are excluded from initial membership activation until the Project Owner approves the applicable waiver policy.
- A later financial reversal triggers reassessment and an auditable review; it does not automatically deactivate an already-active account under the initial policy.
- Preserve existing manual-entry and migration activation behavior.
- Preserve System Owner/Super Admin exemptions and privileged-account protections.

## 6. Agreed cross-module contracts awaiting shared-infrastructure review

The teams have proposed the following interfaces, which must be documented and reviewed with AI-01 before they are treated as frozen:

- Finance idempotent initial-charge operation:
  `ensureInitialMembershipCharges(organizationId, memberId)`
- Finance authoritative settlement status:
  `getInitialMembershipSettlementStatus(organizationId, memberId)`
- Finance checkout challenge validation/redemption using an AI-02 signed, short-lived challenge.
- Versioned Finance events:
  - `MembershipChargeSettled.v1`
  - `MembershipChargeSettlementReversed.v1`
- Finance transactional outbox and durable event recovery.
- Finance-backed activation authorization/finalization bound to a durable AI-02 activation intent and a specific financial snapshot.
- Shared internal service authentication, signing-key management/rotation and event infrastructure coordinated with AI-01.

Do not implement a local substitute for Finance settlement state or shared key-management infrastructure.

## 7. Safe implementation sequence

### AI-02 can prepare independently
1. Add targeted tests around current registration-pending behavior and legacy activation preservation.
2. Specify the activation-intent state machine and persistence shape.
3. Design the Finance event consumer boundary and deduplication behavior.
4. Design an idempotent activation transaction using the existing User, Member and MembershipPeriod records.
5. Identify audit events and organization-scoping requirements.

### Requires finalized AI-01/AI-03 contracts
1. Checkout challenge signing and verification.
2. Finance charge creation integration.
3. Activation authorization prepare/finalize/recovery calls.
4. Settlement event delivery and reconciliation.
5. Reversal event processing.

### Verification
- Unit tests for every state transition and retry.
- Integration tests for duplicate/out-of-order events and concurrent activation.
- Tests proving partial allocations and unreconciled Paybill records cannot activate a member.
- Regression tests proving manual-entry and migration activation still work.
- No production migration, live data mutation, deployment or privileged-account change without explicit Project Owner approval.

## 8. Data handling boundary

This baseline was derived from repository source and Prisma schema inspection. It does not represent a query of production member rows or a copy of live personal data. Existing records must be preserved in place; no production data has been accessed or modified as part of this baseline.
