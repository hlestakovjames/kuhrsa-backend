# AI-02 B0 Legacy Activation Path Audit

Date: 2026-12-04
Branch: `ai-02/b0-membership-lifecycle-foundation`

## Scope

Read-only audit of the existing `membership-activation` lookup, verify and activate endpoints and the corresponding `MembersService` methods. No database, schema, production records or deployed services were changed.

## Findings

### 1. Lookup and verification are broader than token activation

`lookupActivationEligibility()` and `verifyActivation()` recognize these sources:

- `REGISTRATION`
- `MANUAL_ENTRY`
- `MIGRATION_IMPORT`
- `MIGRATION_MANUAL`

Both methods check the stored identity details and require the activation status to remain pending. Verification reports whether initial payment is required for a registration, but verification itself is not payment settlement and does not activate the account.

### 2. Legacy token activation intentionally excludes public registrations

`activateByToken()` permits only:

- `MANUAL_ENTRY`
- `MIGRATION_IMPORT`
- `MIGRATION_MANUAL`

It rejects `REGISTRATION`. This preserves the separation between the legacy activation-token flow and the public-registration/Finance-gated activation process. Do not broaden this source allow-list as a convenience fix.

### 3. Account activation and membership approval are separate state changes

For eligible manual/migration records, `activateByToken()` transactionally:

- sets the linked User password hash and User status to `ACTIVE`;
- sets Member `activationStatus` to `COMPLETED`;
- consumes the one-time MemberActivation token;
- writes an audit record.

It does **not** set Member `status` to `ACTIVE` and does not activate a MembershipPeriod. The separate administrative `approve()/activate()` path changes Member status. Therefore, successful token activation means the user can establish an account; it must not be interpreted as proof that the membership itself is approved, financially settled or currently active.

This appears to be a deliberate two-stage lifecycle in the current source. Preserve it unless the Project Owner explicitly approves a policy change. UI/API responses should avoid implying that account activation alone grants active-member privileges.

### 4. Public registration must remain Finance-gated

The existing public registration route creates an inactive User, pending Member and pending MembershipPeriod. The legacy token endpoint rejects that source. The proposed Finance settlement/authorization protocol remains a separate integration design and is not implemented by this audit.

## Guardrails for subsequent work

- Keep legacy MemberActivation tokens distinct from Finance checkout challenges and activation authorizations.
- Do not set Member status or MembershipPeriod status to active merely because a manual/migration account has completed password activation.
- Keep public registration activation dependent on verified eligibility and Finance's authoritative full-settlement authorization.
- Preserve one-time token consumption and audit logging.
- Before changing the two-stage manual/migration workflow, obtain Project Owner confirmation and assess existing portal expectations and role/permission guards.

## Validation and limitations

The branch's latest recorded Backend CI run for commit `e961c8a002169611af872b65c4181217b4198531` completed successfully. This audit document is a source-level finding, not evidence of a live runtime or production-data test.
