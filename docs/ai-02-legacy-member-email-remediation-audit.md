# AI-02 — Legacy Member Email Remediation Audit

**Status:** Source-level remediation plan; no production data queried or changed  
**Owner:** KUHRSA-AI-02  
**Branch:** `ai-02/b0-membership-lifecycle-foundation`  
**Policy basis:** Project Owner decision D-04 (2026-12-04)

## 1. Purpose

WP-1 now rejects missing or malformed email on new member creation and migration import paths. The Prisma schema still permits nullable `Member.email` and `MigrationBatchRow.email`. This is intentional until legacy data has been inventoried and remediated safely.

This document defines a dry-run process. It does not authorize database access, data correction, backfills, schema migrations, account linking, or production operations.

## 2. Source-level findings

- `User.email` is required and unique in Prisma.
- `Member.email` is nullable.
- `MigrationBatchRow.email` is nullable because migration rows retain source input and validation outcomes.
- New member creation DTOs require a syntactically valid email.
- Member update validation prevents clearing an email; changing the email of a member linked to a User is rejected by the member-profile path and must use AI-01's account email-change/verification workflow.
- Migration row validation now emits `EMAIL_REQUIRED` or `INVALID_EMAIL`; the import path repeats a defensive check and refuses invalid email.
- Public registration already requires email. No login behavior was changed: login may continue to accept email or registration number.
- The existing account-activation token is not an email-verification token. Email verification state and token lifecycle remain an AI-01 dependency.

## 3. Dry-run inventory categories

The eventual read-only inventory should classify, at minimum:

1. **Missing member email:** `Member.email IS NULL` or whitespace-only.
2. **Malformed member email:** non-empty values failing the agreed email syntax/normalization policy.
3. **Member/User mismatch:** linked member and user have different normalized email values.
4. **Unlinked member:** no linked User; member email still must be corrected and verified before account activation.
5. **Duplicate normalized member email:** the same normalized address appears on multiple member records where uniqueness/identity rules require review.
6. **Duplicate or conflicting account identity:** member email corresponds to an existing User or another member in a way that could create an unsafe account link.
7. **Invalid migration source row:** missing or malformed email. Such a row remains invalid and must not be imported until corrected from a reliable source.
8. **Historical migration row:** preserve its original raw email and validation result as audit/source evidence; do not silently rewrite old batch input merely to make the record appear compliant.

The report must include aggregate counts and opaque record identifiers only for authorized reviewers. Do not export passwords, tokens, full national IDs, or unnecessary personal data.

## 4. Remediation rules

- Never invent, guess, reuse, or assign placeholder/shared email addresses.
- Do not automatically copy `User.email` into `Member.email` merely because the records are linked. Reconciliation requires the AI-01 verified-email/account-ownership contract and an auditable decision.
- A member without a linked account must provide a valid address through an approved administrative correction or member-controlled flow, then complete email verification before authenticated account activation.
- A linked account email change must use the shared AI-01 account email-change flow; member profile updates must not independently change one side of the identity.
- Ambiguous, duplicate, disputed, or conflicting records must be quarantined for human review. Do not merge accounts or members automatically.
- Keep registration number as an allowed login identifier, never as a substitute for the mandatory member email.
- Preserve original values and correction provenance in the approved audit mechanism; restrict access to reports and evidence.

## 5. Proposed dry-run workflow

1. Obtain explicit Project Owner authorization and approved read-only access scope.
2. Agree normalized-email comparison rules with AI-01 (case folding, whitespace handling, internationalized addresses, and verification source of truth).
3. Run a read-only query against a consistent snapshot; do not update records.
4. Produce aggregate totals by issue category and a restricted exception list keyed by opaque IDs.
5. Have authorized membership administrators validate corrections against reliable member-supplied or institutional evidence.
6. Apply corrections only through an approved, audited workflow after approval; linked-account changes must use AI-01.
7. Re-run the dry-run inventory and demonstrate zero unresolved member email violations before proposing a non-null schema migration.
8. Prepare a rollback and deployment plan, then request separate Project Owner approval for the schema migration.

## 6. Schema rollout gate

Do not make `Member.email` non-null until:
- all existing Member rows have a valid, approved email;
- duplicate and mismatch exceptions have been resolved;
- account ownership and verification have been checked under AI-01's contract;
- all member-creation/import entry points are covered by tests;
- the Project Owner has approved the migration and rollout plan.

`MigrationBatchRow.email` should not automatically be made non-null: the row model is also a record of rejected raw source input. Invalid rows must remain representable as INVALID with actionable error codes. A future schema decision should preserve this audit capability rather than forcing fake values into historical batch rows.

## 7. Open dependencies

- **AI-01:** canonical email verification state, token lifecycle, verified-account linking, email-change workflow, normalized-email rules, and audit requirements.
- **Project Owner:** authorization for any production inventory, correction workflow, exception policy, and later schema migration.
- **AI-02:** member identity and remediation workflow, validation, safe import gating, and tests.

## 8. Current execution status

- Source-level audit: complete.
- Production/read-only data inventory: not run; no database credentials or production data were accessed.
- Data correction/backfill: not performed.
- Prisma schema migration: not created or applied.
- PR merge/deployment: not performed.


## Additional duplicate-email safeguards

The member create and update paths now reject an email already assigned to another member record. Updates also reject an email already owned by a different User account. The linked account's own email remains unchanged through ordinary member editing and must use the shared account email-change/verification flow owned by AI-01. These checks are application-level safeguards; the nullable legacy Member.email column remains unchanged pending data remediation and owner-approved schema work.
