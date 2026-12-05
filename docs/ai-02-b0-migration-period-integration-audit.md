# AI-02 B0 Migration and Membership Period Integration Audit

Date: 2026-12-04
Branch: `ai-02/b0-membership-lifecycle-foundation`

## Scope

Read-only audit of the CSV/Excel member migration flow in `src/migrations/migrations.service.ts`, its controller and module. No migration batch was uploaded or imported; no production data was accessed or changed.

## Confirmed migration flow

1. Upload accepts only `MIGRATION_IMPORT` or `MIGRATION_MANUAL` sources, parses CSV/Excel and creates a `MigrationBatch`.
2. Each row is validated and stored as a `MigrationBatchRow`, including category, identifiers, academic fields and validation errors.
3. A batch is marked `VALIDATED` only when there are no invalid rows. If any row is invalid, the batch remains `UPLOADED`; import requires the batch to be fully `VALIDATED`.
4. Import claims the batch with a conditional status update from `VALIDATED` to `IMPORTING`, preventing two workers from claiming the same batch concurrently.
5. Each valid row is imported in its own Prisma transaction. The transaction creates the member number, optional inactive User/account and MEMBER role, pending Member, pending MembershipPeriod, optional activation token, audit log and imported-row link.
6. Membership period is generated from the same September–August calendar calculation used by public registration.
7. Welcome notification is attempted after the member transaction commits. Notification failure is logged and does not roll back or mark a successfully imported member as failed.
8. The batch records imported/failed counts and ends as COMPLETED, COMPLETED_WITH_ERRORS or FAILED.

## Eligibility validation findings

- Student import rows require registration number, programme and year of study 1–4.
- Alumni import rows require national ID, programme and a graduation year between 1900 and the current year.
- Lecturer import rows require staff number and position.
- These checks mirror public registration's basic value validation. They do not establish an authoritative graduation confirmation or enforce the student's maximum four-year entitlement over time.
- The migration row schema has no graduation-confirmation evidence/actor/timestamp fields.
- The imported Member is always created with status PENDING and activation status PENDING. Its MembershipPeriod is also PENDING.
- Imported records with an email get an inactive User and MEMBER role; records without an email can exist without a linked User or activation token.

## Period consistency

Migration import does create a pending current September–August MembershipPeriod. This differs from the inspected ordinary administrative `MembersService.create()` path, which did not create a period in the transaction inspected.

Public registration and migration both calculate the September–August period using JavaScript local-time Date constructors. The timezone caveat documented in the eligibility/period audit therefore applies to migration as well.

The unique `(memberId, membershipYear)` constraint prevents duplicate periods for the same member/year, but does not by itself resolve how to reconcile a member imported with a historical period, multiple historical years, a currently active period, or an already-existing member.

## Design implications

1. Preserve the current row-level transaction and post-commit notification pattern.
2. Use one shared membership-period date service for public registration, manual creation and migration; it must take an explicit organization timezone and be covered by boundary tests.
3. Do not treat successful import as membership approval or financial settlement. Imported records remain pending until verification and Finance-backed obligations/authorization are satisfied under the agreed activation contract.
4. Add a reviewed import mode/mapping for alumni graduation confirmation only after the Project Owner defines accepted evidence and authorized confirmer.
5. Define whether migration is for new members only or may reconcile existing members/history. The current implementation rejects several duplicate identifiers and emails rather than merging or linking records; do not introduce automatic merge behavior.
6. Define how historical membership periods and payments are imported/reconciled with Finance. The current flow creates only the current pending period and does not import historical periods or settlement records.
7. Make failed-row retry/recovery semantics explicit before adding retry support; the current batch importer selects rows with VALID status, while failed rows are recorded as FAILED.

## Conclusion

The migration pipeline already provides a safe pending-member baseline and creates a pending current period. It should remain distinct from approval and activation. The main consistency gaps are duplicated date calculation, lack of historical-period reconciliation, no graduation-confirmation evidence, and different period creation behavior in ordinary administrative member creation.

No code, schema, migration batch or production record was changed by this audit.
