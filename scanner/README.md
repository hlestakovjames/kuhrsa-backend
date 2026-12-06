# KUHRSA private document malware scanner

This small HTTP adapter exposes ClamAV scanning to the KUHRSA backend. It accepts raw file bytes over authenticated HTTPS and streams them to the local ClamAV daemon using the INSTREAM protocol. It does not persist uploaded files.

## Endpoints

- `GET /healthz` — reports ready only when ClamAV answers `PING`.
- `POST /scan` — accepts `application/octet-stream`, requires `Authorization: Bearer <SCANNER_API_KEY>`, and returns `{"status":"clean"}`, `{"status":"infected","signature":"..." }`, or a non-2xx response when scanning is unavailable/inconclusive.

Maximum file size is 20 MiB. The scanner API key must be at least 32 characters. Do not expose this service without HTTPS and a private API key.

## Deploy

Build this directory as a Docker image. A production runtime must support long-running containers and outbound access to ClamAV signature mirrors. **No approved no-cost always-on runtime has been selected yet.** Do not deploy to Render, another paid container host or a paid scanning API without separate explicit Project Owner approval. Set a cryptographically random `SCANNER_API_KEY` (32+ characters), expose port 8080 over HTTPS, and ensure the runtime permits enough memory and CPU for ClamAV and an appropriate health-check grace period for initial signature download.

Configure the KUHRSA backend with:

- `EVENT_DOCUMENT_SCANNER_URL=https://<private-scanner-host>`
- `EVENT_DOCUMENT_SCANNER_API_KEY=<same-secret>`

The current draft backend adapter uploads first to a private Cloudflare R2 `quarantine/` key. It retrieves the object, sends the bytes to this service, and only after a clean verdict copies the bytes to a separate private `documents/` key and creates the database record. **Neon Object Storage is the approved target provider, but this adapter has not yet been migrated from R2.** Infected, unavailable, or inconclusive scans are never published; quarantine objects are deleted where possible. Downloads remain gated when scanner configuration is absent.

## Operational safeguards

- Keep the scanner service private where possible; HTTPS and bearer authentication are mandatory in production.
- Rotate the API key in both services together.
- Monitor container health, ClamAV signature freshness, scan latency, and rejected/inconclusive counts.
- Apply platform resource limits and keep ClamAV definitions updated.
- This service scans file contents but does not sanitize macros, repair files, or guarantee detection of every novel threat. Continue enforcing file-type and size allowlists and access controls.


## Transitional R2 quarantine retention

This guidance applies only to the current R2-backed draft. Configure an R2 lifecycle rule to expire objects under the `quarantine/` prefix after a short retention window (for example, 24 hours). This is a backstop for interrupted requests or failed cleanup; it is not a substitute for scanning. Keep the approved `documents/` prefix outside that expiration rule. The bucket must remain private. Replace this section when the approved Neon Object Storage adapter is implemented and tested.
