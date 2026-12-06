# Private file attachments

KUHRSA stores file bytes in a private Cloudflare R2 bucket and metadata in PostgreSQL. The API issues short-lived signed URLs; the bucket must not be public.

## Required backend environment
- `CLOUDFLARE_R2_ACCOUNT_ID`
- `CLOUDFLARE_R2_BUCKET`
- `CLOUDFLARE_R2_ACCESS_KEY_ID`
- `CLOUDFLARE_R2_SECRET_ACCESS_KEY`
- `ATTACHMENT_SCANNER_URL`
- `ATTACHMENT_SCANNER_TOKEN`

Configure these values in the backend deployment environment only. Never commit credentials. Until R2 and scanner configuration is available, uploads cannot complete into a downloadable state.

## Upload flow
1. An authenticated staff member requests `POST /attachments/upload-intent`.
2. The API validates the filename, MIME type, context and size (maximum 10 MiB per file), creates a pending record and returns a five-minute signed PUT URL.
3. The browser uploads directly to R2 with the returned Content-Type header.
4. The browser calls `POST /attachments/:id/complete`; the API verifies object size and content type.
5. The API downloads the object from R2 and submits its bytes to the configured malware scanner.
6. Only a scanner response of `{"status":"clean"}` promotes the file to `AVAILABLE`. A response of `{"status":"infected"}` rejects and removes the object. Missing or unavailable scanner configuration leaves the file quarantined as `PENDING_SCAN`; calling complete again after scanner configuration retries the scan.

## Scanner contract
- `ATTACHMENT_SCANNER_URL`: private HTTPS endpoint accepting a POST of raw file bytes.
- `ATTACHMENT_SCANNER_TOKEN`: bearer token shared with the scanner.

Requests include `Content-Type: application/octet-stream`, `X-Attachment-Name` (URL-encoded) and `X-Attachment-Content-Type`. The scanner must return JSON with exactly `status: "clean"` or `status: "infected"`. It must inspect the complete byte stream, not trust the supplied MIME type or filename, and fail closed on timeout or scanner errors. The endpoint should be a self-hosted ClamAV-backed service or another approved scanner; do not expose it publicly without authentication and network restrictions.

## Campaign use and delivery
- `GET /attachments/campaign/:campaignId` lists files for an organization-scoped campaign.
- Draft campaign attachments are shown in the existing administration campaign workspace.
- A campaign can contain up to five files and 20 MiB total; each file is limited to 10 MiB.
- Dispatch is blocked while any attached file is pending scan or rejected.
- Clean campaign attachments are included as actual file attachments in campaign emails.
- In-app campaign notifications carry attachment references. A member can download only if they have an active member profile and received that exact campaign's in-app notification.
- Member download endpoint: `GET /attachments/member/:id/download`. It returns a short-lived signed URL after checking campaign delivery ownership.
- Email delivery rechecks that all campaign files are still available and within limits before calling Resend.

## Download and deletion
- Staff: `GET /attachments/:id/download` returns a three-minute signed GET URL only for AVAILABLE records in the caller's organization.
- Members: use the member-specific endpoint above; organization membership alone is not enough.
- `DELETE /attachments/:id` removes the object and writes an audit record.
- Keep bucket public access disabled. Restrict bucket CORS to the KUHRSA portal origin, PUT and Content-Type.

## Current boundaries
Campaign and general contexts are supported. Message, support-case and feedback contexts are reserved but rejected until their domain-specific authorization checks are implemented. SMS attachments are not supported. No production migration or production files are uploaded by CI.
