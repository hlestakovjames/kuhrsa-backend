# Private file attachments

KUHRSA stores file bytes in a private Cloudflare R2 bucket and metadata in PostgreSQL. The API issues short-lived signed URLs; the bucket must not be public.

## Required backend environment
- `CLOUDFLARE_R2_ACCOUNT_ID`
- `CLOUDFLARE_R2_BUCKET`
- `CLOUDFLARE_R2_ACCESS_KEY_ID`
- `CLOUDFLARE_R2_SECRET_ACCESS_KEY`

Configure these values in the backend deployment environment only. Never commit credentials.

## Upload flow
1. Authenticated staff request `POST /attachments/upload-intent`.
2. The API validates file name, MIME type, context and size (maximum 10 MiB), creates a pending record and returns a five-minute signed PUT URL.
3. The browser uploads directly to R2 with the returned Content-Type header.
4. The browser calls `POST /attachments/:id/complete`; the API verifies object size and content type.
5. The file remains `PENDING_SCAN` and cannot be downloaded until malware scanning marks it `AVAILABLE`.

## Download and deletion
- `GET /attachments/:id/download` returns a three-minute signed GET URL only for AVAILABLE records in the caller's organization.
- `DELETE /attachments/:id` removes the object and writes an audit record.
- Keep bucket public access disabled. Restrict bucket CORS to the KUHRSA portal origin, PUT and Content-Type.

## Current boundaries
Campaign-draft and general contexts are supported by the initial API. Message, support-case and feedback contexts are reserved but rejected until their domain-specific authorization checks are implemented. Email-dispatch integration and portal attachment controls are follow-up work. Malware scanning is fail-closed: without a configured scanner, files remain quarantined. No production files are uploaded by CI.
