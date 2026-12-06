# AI-02 B0 — Admin Entry, Activation and Membership Period Gap Review

**Status:** Source audit / decision request  
**Branch:** `ai-02/b0-membership-lifecycle-foundation`  
**Scope:** Membership lifecycle only  
**Runtime/schema changes:** None

## 1. Source-verified current behavior

### Public registration
`AuthService.register()` creates, in one transaction:
- a `User` with `INACTIVE` status and no password hash;
- a `Member` with `PENDING` status, source `REGISTRATION`, and activation status `PENDING`;
- a current September–August `MembershipPeriod` with `PENDING` status;
- the default MEMBER role assignment.

The initial Finance charge integration is not implemented in this registration method.

### Admin-created manual entry
`MembersController.create()` calls `MembersService.create(..., MemberSource.MANUAL_ENTRY)`.

The service:
- creates a new User as `INACTIVE` for this source;
- creates a Member with activation status `PENDING`;
- creates a member activation token;
- writes an audit record;
- sends the welcome notification after the transaction.

The inspected `MembersService.create()` transaction does **not** create a `MembershipPeriod`.

### Migration import
`MigrationsService.importRow()` creates:
- a pending Member with the batch's migration source;
- a pending current membership period using `getMembershipDates()`;
- an inactive User and activation token when the row has an email;
- audit and migration-row linkage in the same transaction.

Rows without an email can be imported without a linked User or activation token.

### Activation and approval
The existing manual/migration token activation path completes account activation (User becomes active, activation status becomes completed, token is consumed and audit is written). It does not itself activate the Member record or MembershipPeriod.

`MembersService.approve()` and `activate()` delegate to `changeStatus()`. For eligible sources, this changes only `Member.status` and writes an audit record. It does not change User status, create a missing membership period, or set a period to ACTIVE.

The registration-specific guard prevents ordinary admin approval/activation from bypassing the dedicated registration activation workflow.

## 2. Gaps and risks

1. **Inconsistent period creation:** public registration and migration import create a pending period; ordinary admin manual entry does not.
2. **Approval is not full activation:** the approval endpoint updates the member status only. The account and period have their own lifecycle states.
3. **No demonstrated period activation in the inspected manual token path:** token activation completes the account stage, not the membership-period stage.
4. **Source default deserves call-site verification:** `MembersService.create()` defaults to `REGISTRATION` when neither an override nor DTO source is supplied. The inspected controller supplies `MANUAL_ENTRY`; do not change the default until all callers are confirmed.
5. **Period date logic is not yet unified:** public registration constructs dates locally, while migration import uses `getMembershipDates()`. This can lead to inconsistent timezone/boundary behavior.

## 3. Decisions required before implementation

These are policy/behavior questions, not decisions AI-02 should silently make:

- **D-01 — Manual-entry period creation:** Should every admin-created manual member receive a pending current membership period at creation, matching migration import?
- **D-02 — Manual-entry approval sequence:** Should manual-entry membership approval be allowed only after account activation is complete, or may an authorized administrator approve the membership first while the account remains inactive?
- **D-03 — Period activation authority:** Which explicit event/action should change a period from PENDING to ACTIVE: successful Finance-backed activation, a separate approval action, or a coordinated finalization step?
- **D-04 — Imported members without accounts:** Should an imported member without an email/account still receive a period and remain eligible for later account linking/activation? Current code permits the record and period without a User.
- **D-05 — Historical/import period treatment:** Should migration import create only the current period (current behavior) or support historical periods and their verified status as a separate migration capability?
- **D-06 — Existing-member migration exception:** Confirm the previously agreed ability to import/create existing members before payment migration does not authorize marking their periods active or bypassing later reconciliation.

## 4. Safe implementation direction after decisions

Once the Project Owner confirms D-01 to D-06:
1. Define one timezone-aware membership-period factory/service and reuse it from registration, manual entry and migration.
2. Keep account activation, member approval and period activation as distinct state transitions with explicit preconditions.
3. Make each transition transactional and auditable; ensure retries are idempotent.
4. Add regression tests for each source and each transition, including missing account, expired token, duplicate period and already-active states.
5. Integrate Finance settlement/authorization only through the agreed AI-02/AI-03 contract; do not infer settlement from a client request or from an activation token.

## 5. Guardrails

- This review makes no schema, API, runtime or production-data changes.
- It does not alter the approved student/alumni/lecturer eligibility policy, annual fee policy or September–August membership cycle.
- It does not authorize a payment waiver or any bypass of Finance verification.
- No merge, deployment or production migration is requested.


## Project Owner decision and implementation update

- **D-01 — APPROVED:** Administrator-created manual-entry members receive a current membership period at creation.
- **Implementation:** `MembersService.create()` now creates the current September–August `MembershipPeriod` with status `PENDING` only when the source is `MANUAL_ENTRY`.
- The period is created in the same database transaction as the member record, so a failed period write rolls back manual member creation.
- This does not activate the member, account, or period; it does not mark any Finance obligation as settled and does not bypass the Finance-backed activation workflow.
- Public registration continues to create its own pending period in `AuthService`; migration import continues to create its own pending period in `MigrationsService`. Those paths are not duplicated by this change.
- **Not decided by D-01:** account-activation versus membership-approval ordering, activation-period finalization, account-less imported-member handling, historical migration periods, and migration exceptions remain open under D-02–D-06.
- **Validation status:** implementation committed to the existing AI-02 draft branch. Automated test execution has not yet been verified; do not treat this change as CI-passed or production-ready.


## D-02 — Manual-entry account activation and membership approval

**Status:** Recommendation submitted; Project Owner decision pending.

### Source-verified current behavior

- Manual-entry creation produces an inactive User, a pending Member, a pending activation status, a one-time activation token, and (following D-01) a pending current MembershipPeriod.
- Successful token activation sets the User to ACTIVE, sets Member.activationStatus to COMPLETED, consumes the token, and writes an audit record.
- Token activation does not set Member.status to ACTIVE or MembershipPeriod.status to ACTIVE.
- The separate `approve()` / `activate()` path changes Member.status. The current registration-specific guard does not apply to MANUAL_ENTRY, so an administrator can currently approve a manual-entry member before account activation.
- Neither account activation nor the ordinary approval path, as currently inspected, establishes Finance settlement or activates the MembershipPeriod.

### AI-02 recommendation

Require the linked account activation stage to complete before an ordinary manual-entry membership approval can proceed. The recommended sequence is:

1. Administrator creates the member; User, Member, and MembershipPeriod remain pending as applicable.
2. Member completes the one-time account activation flow; User becomes ACTIVE and Member.activationStatus becomes COMPLETED. Membership remains pending.
3. The system evaluates the relevant membership eligibility requirements and obtains authoritative Finance settlement/activation authorization when required by the agreed AI-02/AI-03 contract.
4. An authorized membership approval/finalization action changes Member.status and MembershipPeriod.status only through the approved lifecycle protocol, transactionally and with an audit record.
5. If account activation is incomplete, expired, or unavailable (for example, an imported record without a linked account), the membership must remain pending. A separately approved account-linking or migration procedure may resolve the missing account; it must not silently bypass the gate.

### Why this is recommended

- Prevents approving a membership whose member cannot yet securely access the account.
- Preserves the distinction between account credentials, member approval, membership-period validity, and financial settlement.
- Aligns the manual-entry lifecycle with the existing two-stage token activation model.
- Avoids treating an admin approval action as a substitute for Finance settlement or activation authorization.

### Required safeguards if approved

- Apply the precondition only to the relevant manual-entry/member sources; do not accidentally change public registration's separate Finance-gated flow or System Owner protections.
- Keep suspension and other restrictive actions available even when activation is incomplete.
- Use an explicit, stable error code when approval is attempted too early.
- Revalidate state inside the approval transaction to reduce race conditions.
- Do not activate the MembershipPeriod in this D-02 change; period activation authority remains D-03.
- Add regression tests for approval before/after account activation, expired/consumed tokens, missing linked User, Finance authorization pending/failed, suspension, and retry behavior.
- Do not infer a Finance waiver or migration exception.

### Project Owner decision required

Should AI-02 enforce the recommended order — **account activation must be completed before manual-entry membership approval** — while keeping membership-period activation as a separate D-03 decision?

No runtime behavior is changed by this recommendation.


## D-02 — Project Owner approval and email-verification extension

**Status:** APPROVED by Project Owner on 2026-12-04.

The Project Owner approved the recommended rule and added a mandatory email-verification step after password creation.

### Approved manual-entry sequence

1. Administrator creates the manual-entry member. The User remains INACTIVE, Member remains PENDING with activationStatus PENDING, and the current MembershipPeriod remains PENDING.
2. Member follows the one-time account activation link and creates a password.
3. After password creation, the system sends an email-verification message to the member's registered email address.
4. Member completes email verification through a single-use, expiring verification link.
5. Only after account activation and email verification are complete may the manual-entry membership be submitted for administrative approval.
6. Membership approval must not itself activate the MembershipPeriod. D-03 remains separate, and Finance settlement/authorization requirements remain authoritative.

### Security and delivery requirements

- Password creation and email verification are distinct states. Password creation alone must not mark the email as verified.
- Verification tokens must be cryptographically random, stored only as hashes, single-use, expiry-bound, and invalidated/replaced safely on resend.
- Verification must be bound to the intended User and email address; changing the email address invalidates prior verification.
- Do not expose verification tokens in logs, audit payloads, analytics, or API responses.
- Resend must be rate-limited and responses must not disclose whether arbitrary email addresses exist.
- Email delivery failure must leave the account unverified and membership pending; provide a safe retry/resend path.
- Audit issuance, successful verification, resend/replacement and administrative approval without storing secrets.
- Approval preconditions must be checked again inside the database transaction. Suspension/restrictive actions remain available regardless of verification state.
- Do not change public-registration Finance-gated activation or legacy migration paths by assumption. Their verification policy must be aligned explicitly with AI-01 and the Project Owner before applying the same gate to those sources.

### Source audit: prerequisite infrastructure not currently present

The inspected backend `User` model has no `emailVerifiedAt` (or equivalent) field and no dedicated email-verification token model was found. The existing `MemberActivation` token is a password/account activation token and must not be reused as an email-verification token. The existing notification service supports email delivery through Resend and persists notification records, but an email-verification workflow, token lifecycle, verification endpoint, and verified-state enforcement were not found in the inspected source.

### Implementation dependencies and safe next steps

1. AI-01 must confirm ownership and the shared authentication/email-verification contract, including whether verification state and token lifecycle belong in the shared Auth foundation.
2. AI-02 owns the membership approval precondition and must consume the authoritative verified-email state; AI-02 must not invent a parallel authentication verification system.
3. AI-01 and AI-02 agree the API/schema contract; AI-03/notification delivery support may be used for outbound email, but delivery does not own verification truth.
4. Implement schema migration, token issue/consume/resend flow, email template/delivery, API endpoints, rate limits, audit events, and transactional approval guard only after the shared contract is agreed.
5. Add tests for password-created-but-unverified, verified, expired/replayed token, changed email, resend, delivery failure, approval race, and suspension.
6. Do not mark any existing account verified by default or migrate verification state without an explicit owner-approved policy.

No runtime or schema behavior is changed by this decision record. The approval rule is accepted; implementation is blocked only on the shared verification contract and required schema/API work, not on further Project Owner approval.


## D-04 — Mandatory email identity for all members

**Status:** PROJECT OWNER CLARIFICATION — MANDATORY EMAIL CONFIRMED (2026-12-04).

The Project Owner clarified that an email address is not optional for any KUHRSA member. Email is required during account activation and login and therefore cannot be omitted for migration/import records or deferred as an optional future account-linking detail.

### Binding requirements

1. Every member record created through public registration, administrator entry, migration import, or later account linking must have a valid email address.
2. A migration row with a missing or invalid email must not create a member record. It must be rejected or retained as a row-level validation error until corrected and re-imported.
3. No placeholder, fabricated, shared, or dummy email addresses may be generated to bypass this requirement.
4. An account must not be activated and authenticated member login must not be granted until the required account activation and email-verification steps are completed.
5. Where an email is already associated with an existing account, linking must follow verified identity/ownership checks and the agreed account-linking authorization flow; email equality alone is not sufficient proof of identity.
6. A valid email address or completed email verification does not activate membership. Member approval, eligibility checks, Finance authorization, and coordinated Member/MembershipPeriod activation remain governed by D-02 and approved D-03.
7. Migration validation and tests must explicitly cover missing, malformed, duplicate, and already-registered email addresses. Errors must be actionable without exposing whether arbitrary accounts exist.

### Existing implementation gap

The inspected migration path currently permits rows without an email to create a Member and MembershipPeriod without a linked User or activation token. This behavior conflicts with the Project Owner's mandatory-email requirement and must be removed in a controlled AI-02 implementation. Until then, the gap is documented; no production data or migration has been changed.

### Scope and guardrails

This requirement applies consistently to all member categories and all member-creation sources. It does not authorize automatic account linking, automatic email verification, membership activation, or Finance bypass. AI-01 must confirm the shared email-verification and account-linking contract before implementation of shared authentication behavior.


## D-05 — Historical membership periods in migration

**Status:** APPROVED by Project Owner (2026-12-04).

The migration capability must support importing historical membership periods when reliable supporting records are available.

### Binding requirements

1. Import historical periods with their actual recorded start/end dates and membership year; do not fabricate or infer unsupported dates.
2. Preserve the source evidence and provenance for each imported period, including the migration batch/row and any supplied reference or verification metadata supported by the existing migration model.
3. Historical period status must reflect verified source evidence and the approved migration mapping. Presence in an old register alone is not proof of active or paid membership.
4. Do not mark a historical period ACTIVE or financially settled solely because it was imported. Financial settlement remains subject to Finance reconciliation and authoritative Finance records.
5. Validate date ranges, overlapping/duplicate periods, member identity, and organization boundaries. Reject or quarantine ambiguous/conflicting rows with actionable errors rather than silently overwriting records.
6. Historical import must be idempotent and auditable, with safe retry behavior and no duplicate period creation.
7. Current-period activation continues to follow D-03. Importing historical periods does not activate the current period or bypass eligibility, verification, approval, or Finance authorization.

### Login identifier clarification

The Project Owner clarified that KUHRSA login supports **either email address or registration number**. This does not make the email address optional: every member record must still have a valid email address. The login identifier may be either of the two supported identifiers, while email remains mandatory for the member record and required account/email-verification workflows.

### Implementation status

This is an approved requirement, not yet a claim that historical-period import is implemented. AI-02 must inspect the existing migration schema and period constraints before proposing the smallest safe schema/service/API changes. No production migration or data change is authorized by this decision alone.


## D-06 — Existing-member migration before Finance payment migration

**Status:** APPROVED by Project Owner (2026-12-04).

Existing members may be imported or created in KUHRSA before historical/current payment migration and reconciliation are complete, so membership-register preparation is not blocked by the Finance migration schedule.

### Binding requirements

1. Import/create the member identity and required membership-period records with pending/non-active status where financial or other activation requirements remain unverified.
2. This sequencing exception is strictly for preparing the membership register; it is not a payment waiver, settlement confirmation, membership activation, or authorization to bypass verification or eligibility.
3. Do not infer payment from an old register, membership card, verbal claim, imported status, or presence of a member record.
4. Finance remains authoritative for payment records, allocations, reconciliation, balances and settlement status.
5. Members whose historical payment evidence is incomplete remain pending for the relevant financial determination until Finance completes reconciliation or an explicitly approved adjustment process.
6. Historical periods may be imported under D-05 when supported by reliable records, but their status and financial state must not be upgraded without the required evidence and authority.
7. All imports and subsequent reconciliation/activation actions must be auditable and safe to retry. No production data changes or bulk activation are authorized by this policy.

### Implementation status

D-06 is an approved sequencing rule. It does not alter the D-02 account/email-verification requirements or D-03 coordinated activation protocol. No runtime/schema changes or production data operations are performed by this decision record.
