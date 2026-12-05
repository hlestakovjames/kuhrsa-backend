# AI-02 Secretariat correspondence register — implementation slice

## Scope
This slice replaces the synthetic correspondence register foundation with persisted, organization-scoped records. It covers incoming and outgoing correspondence registration, filtering, status tracking and an append-only activity trail.

## API
- `GET /secretariat/correspondence` — requires `secretariat.correspondence.read`; optional `direction=INCOMING|OUTGOING`.
- `POST /secretariat/correspondence` — requires `secretariat.correspondence.manage`; creates a registered record.
- `POST /secretariat/correspondence/:id/status` — requires `secretariat.correspondence.manage`; applies a constrained workflow transition and records the activity.

The organization and actor are always derived from the authenticated principal. Clients cannot supply an organization ID, actor ID, reference number or initial status.

## Workflow safety
Statuses are REGISTERED, UNDER_REVIEW, ACTION_REQUIRED, CLOSED and ARCHIVED. This is an administrative tracking lifecycle only. It does not represent approval, legal authorization, signature, dispatch, delivery or publication. No signatory authority or executive approval matrix is assumed. Outgoing correspondence is recorded as a register item; this API does not send or dispatch it.

## Data and audit
The additive Prisma migration creates a correspondence record and child activity table. Organization-scoped uniqueness protects reference numbers. Each create/status action writes an AuditLog entry in the same transaction as the record/activity update.

## Integration dependencies
- AI-01 must register/grant the permission codes `secretariat.correspondence.read` and `secretariat.correspondence.manage` under its shared permission governance. No roles or grants are seeded here.
- AI-01 shared authorization, organization-scope and audit conventions remain authoritative.
- AI-03 file storage/notification delivery is not duplicated. Attachments, official-letter issuance, notices, approvals, signatories, dispatch/delivery evidence and retention policy remain outside this slice.
- Migration is additive and has not been applied to any environment.

## Validation notes
This is a draft implementation branch. CI must validate Prisma generation, tests and build before review. Do not merge or deploy without Project Owner approval.
