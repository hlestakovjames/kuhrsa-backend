# AI-02 Secretariat document register and reports

## Scope
This slice adds an organization-scoped metadata register and aggregate operational reports.

## Document register
- `GET /secretariat/documents` requires `secretariat.documents.read`.
- `POST /secretariat/documents` requires `secretariat.documents.manage`.
- Records contain a generated register reference, title, document type, optional description and registering actor.
- `storageStatus` starts as `PENDING_STORAGE_LINK`; `storageObjectId` is nullable and intentionally not populated by this workflow.
- This is metadata-only. It does not upload, retrieve, preview, download, share, delete or authorize access to files.
- Actual storage linkage must wait for AI-03's approved storage-object contract and access-control adapter.

## Reports
- `GET /secretariat/reports` requires `secretariat.reports.read`.
- All queries are scoped by the authenticated user's organization.
- Returns counts grouped by correspondence direction/status and letter/notice draft status, plus document totals and pending storage-link count.
- Does not return correspondence contents, member data, exports or cross-organization aggregates.

## Security and governance
- Actor and organization are derived from the authenticated principal.
- Document creation is transactionally audited.
- Permission identifiers require AI-01 registration/grants. No role grants are seeded here.
- No retention, confidentiality classification, approval, signatory, issuance, publication or dispatch policy is inferred.
- Migration is additive and must not be applied until reviewed and approved through the normal deployment process.
