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
