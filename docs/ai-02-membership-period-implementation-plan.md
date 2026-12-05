# AI-02 — Membership Period Implementation Plan

**Status:** Engineering plan / source-audited proposal  
**Branch:** `ai-02/b0-membership-lifecycle-foundation`  
**Owner:** KUHRSA-AI-02  
**Runtime/schema/data changes:** None in this plan  
**Decision baseline:** Project Owner approvals D-01 through D-06 (2026-12-04)

## 1. Purpose and approved policy baseline

This plan turns the approved membership lifecycle decisions into an ordered implementation programme. It does not freeze cross-agent contracts or authorize production migrations.

Binding policy:
- Every member record has a valid mandatory email address. Login accepts either email or registration number; this does not make email optional.
- Member account activation and email verification are distinct. Manual-entry membership approval requires both; AI-01 must provide the authoritative shared email-verification contract.
- Historical periods may be imported only where reliable source evidence supports the actual dates and status. Import does not establish payment settlement.
- Existing members may be imported before Finance payment migration is complete. This is a sequencing allowance only, not a waiver or activation bypass.
- Member and MembershipPeriod become ACTIVE together in the D-03 coordinated finalization transaction, only after applicable eligibility/verification/approval checks and Finance authorization.
- Membership cycle is September–August. Organization timezone is configurable; it must not be inferred from the server timezone or silently defaulted when missing/invalid.
- Historical period import must not activate the current period.

## 2. Source-audited current implementation

### 2.1 Membership period model

The current Prisma `MembershipPeriod` model contains:
- `memberId`, `organizationId`, `membershipYear`
- `startsAt`, `endsAt`
- `status` (PENDING, ACTIVE, EXPIRED, CANCELLED)
- `activatedAt`, timestamps
- unique constraint `(memberId, membershipYear)`

It has no explicit historical-import provenance/evidence fields and no relation to a migration row.

### 2.2 Creation paths

- `AuthService.register()` creates a PENDING current period.
- `MembersService.create()` creates a PENDING current period for MANUAL_ENTRY following D-01.
- `MigrationsService.importRow()` creates a PENDING current period using a private date helper.
- These paths contain separate date calculations and currently use JavaScript local-time Date constructors.

### 2.3 Migration limitations confirmed in source

- `MigrationBatchRow` represents one member row and has one email field; no historical-period child records exist.
- `ExcelParser.parse()` reads only the first worksheet.
- `CsvParser` parses one flat CSV dataset.
- The migration validation currently allows an empty email; it checks duplicate/existing email only when one is supplied.
- The importer creates a User and activation token only when `row.email` is present.
- `Member.email` and `MigrationBatchRow.email` are nullable in Prisma, although the User email is required.
- The importer creates only one current membership period per member.
- Existing uniqueness on `(memberId, membershipYear)` prevents duplicate periods for a member/year but does not by itself validate overlapping ranges or retain source evidence.

### 2.4 Timezone dependency

- The Organization model currently has no timezone field.
- The current date helpers use host-local `getMonth()`, `getFullYear()`, and local Date constructors.
- `package.json` does not currently include a timezone conversion library.
- AI-01 must confirm the authoritative organization-settings contract, field name, read path, validation, and bootstrap/default behavior before runtime date calculations are consolidated.

## 3. Proposed implementation work packages

### WP-1 — Mandatory member email enforcement

**AI-02 ownership:** Yes, subject to coordinated schema rollout.

**Implementation status (2026-12-04):** Initial application-layer enforcement and regression tests have been committed on the AI-02 draft branch. Migration rows now reject missing/malformed email; importRow repeats the check defensively; member creation DTO requires email; member updates cannot clear email and require remediation when an existing legacy record has no valid email; a linked account's email cannot be changed through the member-profile endpoint and must use the shared account email-change/verification flow. Public registration already required email and login behavior was not changed. The Prisma Member.email and MigrationBatchRow.email columns remain nullable intentionally pending a legacy-data inventory/remediation and separately approved schema migration. CI/test execution remains to be verified.

1. Require a syntactically valid email in migration row validation. Missing and malformed email receive distinct actionable row errors.
2. Require email in all member-creation DTOs/services, including manual entry, and preserve email normalization.
3. Ensure migration never creates a Member without a valid email or a linked User account under the approved account-creation flow.
4. Preserve login support for either email or registration number. Do not use registration number as a substitute for a missing email field.
5. Audit every member-creation source and import path for nullable email assumptions.
6. Plan a safe database transition: identify existing null/invalid Member.email rows, produce a remediation report, require owner-authorized correction, then make the column non-null only after data is clean. Do not invent addresses or backfill placeholders.
7. Add tests for missing, malformed, duplicate, and already-used email; ensure invalid rows are not importable.

**Acceptance:** no new member record can be created without a valid email; login identifier flexibility remains unchanged; legacy records are not silently altered.

### WP-2 — Shared timezone-aware membership-cycle service

**AI-02 ownership:** Domain algorithm; AI-01 owns shared organization setting contract.

1. Implement one pure membership-cycle function accepting an explicit `asOf` instant and validated IANA timezone.
2. Return `membershipYear`, inclusive `startsAt`, and exclusive `endsAt` for the September-to-September boundary.
3. Represent periods as half-open intervals `[startsAt, endsAt)`; the end is midnight at the start of the next cycle, not 23:59:59.999.
4. Convert local organization boundary instants to UTC instants deterministically. Do not rely on process timezone.
5. Fail safely when timezone configuration is missing or invalid; no silent fallback to server timezone or a hardcoded Kenya timezone.
6. Replace duplicate calculations in registration, manual entry, and migration only after AI-01 confirms the setting contract.
7. Add boundary tests for local August 31 / September 1, leap years, year changes, UTC offsets, invalid timezone, missing configuration, and duplicate period creation.

**Acceptance:** all creation paths return the same period for the same organization and instant, independent of server location/timezone.

### WP-3 — Historical-period migration data contract

**AI-02 ownership:** Migration domain and membership period records. Requires AI-01 settings and AI-03 settlement alignment where payment evidence is involved.

Recommended input model:
- Keep member identity/profile import separate from period history.
- Add a dedicated historical-period dataset/worksheet for XLSX and corresponding CSV import format, with one period per row.
- Resolve each period row to a member using a stable member identifier (prefer registration/admission number, national ID or staff number according to category; email is mandatory but is not the sole identity proof).
- Include actual `membershipYear`, local start date, local end date, source-record reference, source status/claim, and evidence reference/attachment metadata where supported.
- Do not accept client-supplied `ACTIVE` or `PAID` as authoritative status. Treat source status as a claim requiring an explicit mapping/review decision.
- Store import provenance and verification/review outcome in durable records linked to the resulting MembershipPeriod and migration batch/row.
- Validate date ordering, membership-year consistency, overlapping periods, duplicate member/year, cross-organization references, and identity ambiguity.
- Make period import idempotent. A repeated row must not create duplicate periods or overwrite a previously verified period without an explicit correction workflow.
- Retain invalid/ambiguous rows with actionable error codes and a review path.

**Schema design to evaluate before coding:**
- A normalized period-import row model linked to MigrationBatch and resolved Member, rather than embedding arbitrary arrays in a member row.
- A provenance/evidence relation for imported MembershipPeriod records (batch row, source reference, imported actor/time, review decision/actor/time).
- Avoid overloading `MembershipPeriod.status` to represent financial settlement. Finance owns settlement truth and AI-02 consumes it through the agreed contract.

The exact XLSX sheet/CSV packaging and evidence storage mechanism must be reviewed with AI-01 (shared file storage) and AI-03 (financial source references) before contract freeze.

**Acceptance:** reliable historical dates and provenance survive import; ambiguous evidence is quarantined; no imported historical row can activate current membership or assert payment settlement.

### WP-4 — Coordinated activation finalization (D-03)

**AI-02 ownership:** Member eligibility and membership state transitions. Requires AI-01 shared auth/verification and AI-03 Finance authorization contracts.

1. Preserve account activation, email verification, administrative membership approval, and membership-period activation as distinct stages.
2. Create a durable activation intent and idempotent finalization flow.
3. Before finalization, verify linked account state, verified email, membership approval, member category/eligibility, membership period boundaries, and any other applicable policy gates.
4. Obtain Finance's authoritative activation authorization for required charges; do not infer settlement from browser input, migration status, imported records, or notification delivery.
5. In one AI-02 database transaction, activate Member and the matching MembershipPeriod together, persist activation intent state, and write audit evidence.
6. Do not activate a future period before its configured local start boundary.
7. Reversal events trigger reassessment/audit; no automatic deactivation unless a separate Project Owner policy explicitly authorizes it.
8. Keep retries idempotent and recoverable after service interruption.

**Acceptance:** no Member ACTIVE / period PENDING split caused by the approved activation path; no activation without Finance authorization and verified eligibility; replay/reversal behavior is deterministic.

### WP-5 — Reconciliation, tests and rollout

1. Build unit tests for cycle calculation, validation, historical period parsing, duplicate/overlap detection, and status mapping.
2. Build service tests for all creation sources and D-03 finalization gates.
3. Build migration tests proving missing email rows are invalid and cannot be imported.
4. Add integration tests for historical period imports, idempotent retry, partial batch failures, and concurrent duplicate imports.
5. Produce a dry-run report for legacy records with missing email, invalid dates, duplicate periods, or ambiguous evidence.
6. Apply schema migrations only after data remediation strategy and cross-agent contract review.
7. Deploy only after Project Owner approval; this plan authorizes no production migration, bulk correction, merge, or deployment.

## 4. Dependencies and ownership

| Dependency | Owner | Required confirmation |
|---|---|---|
| Organization timezone setting | AI-01 | Canonical setting key, IANA validation, retrieval API, bootstrap behavior |
| Email verification state/token lifecycle | AI-01 | Authoritative verified state and shared token/API contract |
| Account linking and login identifiers | AI-01 + AI-02 | Email or registration-number login; mandatory email on member identity; verified identity checks for linking |
| Finance activation authorization and settlement | AI-03 | Authoritative charge status, activation authorization, reversal and recovery contracts |
| File/evidence storage | AI-01 / AI-03 | Approved private storage reference and access controls |
| Historical status mapping and evidence sufficiency | Project Owner + AI-02, with AI-03 for payments | No automatic paid/active inference; confirm review authority and source evidence policy |

## 5. Recommended implementation order

1. Obtain AI-01 confirmations for timezone, email verification and account linking.
2. Implement WP-1 mandatory email validation and source-path regression tests (with a legacy-data remediation report before any non-null database migration).
3. Implement WP-2 shared timezone-aware cycle service after the settings contract is stable.
4. Freeze the historical-period import contract and schema for WP-3; then implement parsers, validation, provenance and tests.
5. Implement WP-4 coordinated Finance-backed activation only after AI-01 and AI-03 contracts are frozen.
6. Complete WP-5 validation and request Project Owner approval for schema rollout/production operations.

## 6. Explicitly not authorized by this plan

- No production database migration or data correction.
- No automatic email invention, verification, account linking, payment waiver, or membership activation.
- No hardcoded timezone fallback.
- No assumption that historical register presence proves paid/active status.
- No API/schema contract freeze on behalf of AI-01 or AI-03.
- No PR merge or deployment.
