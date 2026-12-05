# Member Services — idempotency and concurrent workflow integrity

## Idempotent submission

Each member request submission requires an `Idempotency-Key` scoped to the member. The service computes a SHA-256 fingerprint over the normalized service code, subject and description.

- Replaying the same key with the same canonical payload returns the original request.
- Reusing the same key with a different payload returns `IDEMPOTENCY_KEY_REUSED`.
- Concurrent identical submissions are resolved by the unique `(memberId, idempotencyKey)` constraint; the losing request reloads and compares the winner.
- Existing rows created before the fingerprint column was introduced are compared against their persisted service code, subject and description on first replay, then receive a backfilled fingerprint.
- The fingerprint is not exposed in member or staff response DTOs.

## Concurrent status transitions

A staff transition is based on the request's observed status and `updatedAt`. The service performs a conditional update using both values in one transaction. If another actor has changed the row first, the conditional update affects zero rows and the caller receives `SERVICE_REQUEST_CONCURRENT_UPDATE`.

The status update, activity record and audit record are committed together. No activity or audit entry is written for a rejected stale transition.

## Verification status

Focused Jest tests cover identical replay, payload mismatch, the unique-key race, stale status transition rejection and atomic activity/audit behavior. The branch requires CI and integrated migration validation before merge.
