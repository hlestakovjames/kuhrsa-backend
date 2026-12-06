# AI-02 B0 Activation Intent — Design Proposal

**Status:** proposal for AI-01/AI-03 review; not a frozen cross-service contract.  
**Scope:** Membership Management registration activation only.  
**Persistence principle:** reuse existing `User`, `Member`, `MembershipPeriod` and `AuditLog` records. Add a dedicated activation-intent record only after shared protocol review.

## 1. Separate security artifacts

These artifacts grant different permissions and must not be conflated:

| Artifact | Issuer | Purpose | Must not authorize |
|---|---|---|---|
| Registration verification result | AI-02 | Confirms supplied identity details match the pending member record | Payment, checkout, or activation |
| Checkout challenge | AI-02 | Allows Finance to initiate checkout for the verified member and permitted initial fee codes | Settlement or membership activation |
| Activation intent | AI-02 | Durable correlation record for one member activation attempt | Payment or financial eligibility |
| Activation authorization | Finance | Records Finance's finalized point-in-time decision that required charges are satisfied | Direct mutation of membership/account status |

## 2. Proposed activation-intent lifecycle

The following is a proposed AI-02-owned state machine. Names may change during the AI-01/AI-03 review.

- `PENDING_FINANCIAL_AUTHORIZATION`: registration verification is complete; AI-02 has created a durable intent and requested Finance authorization.
- `AUTHORIZATION_PREPARED`: Finance has returned a prepared authorization bound to a financial snapshot; finalization is pending.
- `AUTHORIZED`: Finance has durably finalized the authorization. AI-02 may attempt its activation transaction.
- `ACTIVATED`: AI-02 has atomically activated the account/member and activated or updated the existing membership-period record.
- `REJECTED`: eligibility or financial requirements failed.
- `EXPIRED`: an unfinalized intent or prepared authorization expired.
- `REVIEW_REQUIRED`: a post-authorization financial reversal or inconsistency requires auditable reassessment.

The activation intent is durable and idempotent. A retry for the same member and registration activation operation must recover the existing intent rather than create competing active intents.

## 3. Preconditions for AI-02 activation

AI-02 may perform the final activation transaction only when all of the following hold:

1. The intent belongs to the same organization and member as the pending registration.
2. Registration verification is complete and remains valid under the agreed policy.
3. The member source is `REGISTRATION`, the account is inactive and the member has not already completed activation.
4. Finance has returned a valid finalized authorization for this exact intent.
5. The authorization covers both required fee codes: `ADMISSION_REGISTRATION` and `ANNUAL_MEMBERSHIP`.
6. Both charges are fully settled according to Finance's authoritative snapshot.
7. No waiver is counted until the Project Owner approves the waiver policy.
8. The membership period is the existing pending period for the correct membership year, or an idempotent create is safe under the existing unique `(memberId, membershipYear)` constraint.

AI-02 does not calculate payment balances or infer settlement from the member's financial-status summary field.

## 4. Activation transaction

The AI-02 database transaction should:

1. Lock or conditionally update the activation intent so concurrent workers cannot both activate it.
2. Revalidate the local member/user/period states and the finalized Finance authorization reference.
3. Set the member status to `ACTIVE`.
4. Set the user status to `ACTIVE` and store the password credential only through the approved activation/password flow.
5. Set the membership activation status to `COMPLETED`.
6. Activate the existing pending membership-period record (or use a unique-key-safe upsert if the period is absent).
7. Mark the intent `ACTIVATED` and record the authorization ID and financial snapshot reference.
8. Write an audit record in the same transaction.

Notification delivery occurs after commit and must not roll back activation.

This transaction cannot be made atomic with Finance's database. The Finance-backed finalization protocol is therefore required; a local version comparison alone is insufficient.

## 5. Reversal behavior

- A reversal before Finance finalization prevents authorization.
- A reversal after Finance finalization but before AI-02 commits activation must be handled according to the agreed finalization lease/hold semantics. Finance and AI-02 must define how the finalized authorization is honored, cancelled or marked for recovery.
- A reversal after activation produces `REVIEW_REQUIRED` and an auditable reassessment. Under the initial policy it does not automatically deactivate the account.
- Financial facts remain Finance-owned; AI-02 records the membership decision and review outcome.

## 6. Recovery and idempotency

- AI-02 persists the intent before making remote Finance calls.
- Every remote operation uses a stable idempotency key derived from the intent and operation.
- A timeout after a Finance call is an unknown outcome, not a failure. AI-02 queries Finance by intent/authorization ID before retrying.
- Duplicate or out-of-order Finance events are deduplicated by `eventId`; the consumer then retrieves the authoritative status for the affected member.
- Periodic reconciliation scans non-terminal intents and reconciles them with Finance's authorization/status APIs.
- Terminal activation is idempotent; repeated events or API retries return the existing outcome.
- Intent and event processing records contain no raw checkout JWT, private signing material, password or raw activation token.

## 7. Shared infrastructure decisions required

AI-01/AI-03 must agree before implementation on:

- internal service authentication and authorization;
- asymmetric signing algorithm, `kid`, key rotation and revocation;
- checkout challenge claims and redemption semantics;
- activation authorization prepare/finalize/lookup/cancel/recovery APIs;
- finalization lease/hold expiry and reversal interaction;
- event envelope, outbox delivery, cursor recovery and retention;
- authorization of waiver settlement (currently excluded pending Project Owner policy).

## 8. Acceptance tests

1. A verified registration with either required charge unpaid cannot activate.
2. A partial allocation cannot satisfy either initial fee.
3. An unreconciled Paybill record cannot satisfy a charge.
4. A checkout challenge cannot be used as an activation authorization.
5. A prepared or expired authorization cannot activate a member.
6. A finalized authorization is bound to the correct organization, member, intent and charge snapshot.
7. A duplicate Finance event cannot create a second activation or membership period.
8. Concurrent activation attempts produce one terminal activation.
9. A timeout after Finance finalization can be recovered without issuing duplicate authorizations.
10. A post-activation reversal creates an auditable review without automatic account deactivation.
11. Manual-entry and migration activation remain unaffected.
12. System Owner/Super Admin exemptions and protections remain intact.

No database migration or production data change is authorized by this proposal.
