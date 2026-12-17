# KUHRSA platform-wide file attachments

KUHRSA stores file bytes in the private kuhrsa-attachments Neon Object Storage bucket and attachment metadata in the existing KUHRSA production PostgreSQL database. The storage project is separate because the existing kuhrsa-db project is in AWS London (aws-eu-west-2), where Neon Object Storage is not yet available. The dedicated storage project is in AWS Frankfurt (aws-eu-central-1).

The storage service is designed as a shared platform capability, not a campaign-only feature. Domain modules must authorize their own records before calling the shared attachment service. A generic context identifier is never sufficient authorization.

## Neon storage environment

Configure these backend-only variables in the backend deployment environment:

- AWS_ENDPOINT_URL_S3=https://br-orange-rice-bhylgrsh.storage.c-10.eu-central-1.aws.neon.tech — branch S3 endpoint.
- AWS_REGION=eu-central-1
- NEON_STORAGE_BUCKET=kuhrsa-attachments
- AWS_ACCESS_KEY_ID — scoped Neon storage credential token ID.
- AWS_SECRET_ACCESS_KEY — S3 secret returned once when the scoped credential is issued.
- ATTACHMENT_SCANNER_URL
- ATTACHMENT_SCANNER_TOKEN

Never commit credentials, expose them to the browser, or log presigned URLs. The storage credential should be scoped to storage read/write on the dedicated storage project's production branch. Rotate it if exposed or when operational policy requires.

The storage project currently has a private bucket. It is separate from the KUHRSA database project, so object data does not automatically branch with database preview branches. Use a separate storage project/branch for non-production test data; production uploads must remain isolated from test workflows.

## Shared attachment lifecycle

1. An authenticated user requests an upload intent through the owning module's authorized endpoint.
2. The domain adapter validates that the target record exists, belongs to the authenticated organization, and is writable by that user.
3. The shared service checks file policy, creates metadata, and returns a short-lived signed PUT URL.
4. The browser uploads directly to private Neon Object Storage. S3 credentials never reach the browser.
5. The caller completes the upload; the API verifies object metadata and claims the record for scanning.
6. The scanner inspects the actual bytes. Only an explicit clean result promotes the file to AVAILABLE.
7. Downloads are issued as short-lived signed GET URLs only after the owning domain's access rules pass.
8. Deletion is audited and coordinated with the attachment lifecycle; files are not made public.

## File policy

- Maximum 10 MiB per file.
- Allowed types: PDF, DOC/DOCX, XLS/XLSX, JPEG, PNG, WebP and plain text.
- MIME declarations are not a substitute for file-signature validation. The current campaign adapter validates supported file signatures and persists SHA-256 after reading the verified object bytes. Upload-intent quota checks use serializable database transactions; scan promotion and deletion use conditional state transitions.
- Campaigns currently allow up to five files and 20 MiB total.
- Campaign email delivery rechecks that all attached files are clean and available before sending.
- Campaign email delivery checks the base64-encoded attachment payload against a 30 MiB application limit; the raw object limit alone is not used as a proxy for encoded message size.
- SMS attachments are not supported.

## Malware scanning

The scanner is a separate long-running service in deployment/attachment-scanner. Its single-container image includes the HTTP adapter and ClamAV daemon; the ClamAV TCP listener is restricted to container loopback.

- ATTACHMENT_SCANNER_URL: HTTPS endpoint accepting a POST of raw file bytes.
- ATTACHMENT_SCANNER_TOKEN: bearer token shared with the scanner.
- The scanner inspects the complete byte stream, does not trust MIME type or filename, and fails closed on timeout or errors.
- Missing scanner configuration leaves files quarantined and unavailable.
- Render Free is not a suitable production host for this workload: its 512 MB memory limit and sleep-on-idle behavior are not dependable for ClamAV scanning. Use an always-on host with adequate memory (plan for at least 3 GiB RAM (4 GiB preferred) and validate with load tests), or obtain explicit approval for a suitable paid instance. Do not create a paid resource without approval.

## Platform integration model

The attachment service owns object storage, metadata, scan state, checksums, lifecycle and signed transfer operations. Each domain owns target-record authorization and business rules.

Planned integrations:

- Membership: member applications, verification evidence and membership records (AI-02 owns domain authorization).
- Finance: receipts, invoices, payment evidence and finance records (AI-03 owns finance records).
- Communication: campaign assets, message attachments, support-case evidence and feedback attachments (AI-03).
- Events & Activities: event documents, schedules, attendance evidence and activity reports (AI-03).
- Governance: meeting papers, minutes, resolutions and governance records (AI-02 owns domain authorization).
- Resources & Documents: shared resources and document library (AI-03).
- Reports & Analytics: generated report exports and supporting evidence (AI-03).
- ICT & System Services: system operational records, approved exports and technical evidence (AI-03, with AI-01 for shared platform controls).

These integrations must be delivered through domain-specific adapters/permissions. Do not enable arbitrary contextType/contextId values before the relevant module has a real authorization check. The current implementation enables campaign attachments first; broader module integrations are phased work.

## Separate Document Management layer

A future Document Management Service will build on the same private storage and attachment lifecycle. It will provide standalone organisational documents, folders, versions, metadata, controlled sharing and approval workflows. It is intentionally separate from record attachments so that uploading evidence to a payment, event or support case does not automatically create a library document.

## Current deployment boundary

The bucket is provisioned in the dedicated Neon storage project. Backend credentials, Vercel environment variables, scanner hosting and the production database migration are not configured by this source change. Do not enable live uploads until those steps and the security checks above are complete. No campaign has been dispatched and no member email/SMS has been sent as part of this work.
