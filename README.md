# KUHRSA Backend API

NestJS backend for the Kisii University Human Resource Students' Association (KUHRSA) platform. This repository owns the API, authorization enforcement, business services and PostgreSQL persistence.

## Related repositories

- [KUHRSA public website](https://github.com/hlestakovjames/kuhrsa-frontend)
- [KUHRSA Member and Administration portal](https://github.com/hlestakovjames/kuhrsa-portal)
- [KUHRSA system documentation](https://github.com/hlestakovjames/kuhrsa-documentation)

Read the documentation repository's [Collaborator Start Here](https://github.com/hlestakovjames/kuhrsa-documentation/blob/main/COLLABORATOR-START-HERE.md) before starting project work. The central documentation repository is authoritative for approved requirements, architecture, module status, API contracts and engineering ownership.

## Technology

- NestJS 11 and TypeScript
- Prisma 7 with PostgreSQL
- JWT authentication and role/permission authorization
- DTO validation, Helmet security headers, CORS allowlisting and global request throttling

The exact dependency versions are maintained in `package.json` and the lockfile.

## Backend domains currently registered

The inspected `src/app.module.ts` registers:

- Prisma
- Auth
- Users
- Roles
- Permissions
- Members
- Dashboard
- Health
- Migrations
- Reports
- Notifications
- Governance
- Finance
- Events & Activities (shared event/activity domain)

This is a list of registered feature areas, not a claim that every related workflow is complete. Consult the [module register](https://github.com/hlestakovjames/kuhrsa-documentation/blob/main/05-module-specifications/module-register.md) and [implementation audit register](https://github.com/hlestakovjames/kuhrsa-documentation/blob/main/12-implementation-roadmap/implementation-audit-register.md) for evidence-based status, then verify against current source.

## Prerequisites

- Node.js version compatible with the repository's package/tooling configuration
- npm
- PostgreSQL database accessible to the configured Prisma adapter

Do not infer production settings from local defaults. Obtain approved environment configuration from the project owner or controlled deployment configuration. Never commit secrets or real member data.

## Setup

```bash
npm install
```

Configure the required environment values for the target environment before starting the service. Inspect the Prisma service and deployment configuration for the exact database connection requirements. Do not copy production credentials into local files or documentation.

## Development and verification commands

```bash
# Start the API in watch mode
npm run start:dev

# Build the application
npm run build

# Run unit tests
npm run test

# Run end-to-end tests
npm run test:e2e

# Run test coverage
npm run test:cov

# Run lint
npm run lint
```

The repository's `package.json` is the source of truth for available scripts. Note that the current lint script invokes ESLint with `--fix`, so review the resulting working-tree changes before committing.

The application defaults to port `3001` when `PORT` is not supplied. CORS origins are controlled by `NODE_ENV` and `FRONTEND_URL` in `src/main.ts`; confirm the current deployment origins before changing them.

## API and security conventions

The inspected bootstrap configures:

- Helmet security headers.
- CORS with environment-dependent allowed origins and credentials.
- Global DTO validation with transformation, whitelist and rejection of non-whitelisted properties.
- Global throttling configured for 100 requests per 60 seconds.

Authentication and permission enforcement must be checked at the controller/route and guard level. Client-side visibility checks in the portal are not authorization. Organization-scoped services must enforce tenant boundaries on the server.

Use the central API inventory and verify exact route decorators, DTOs, response shapes, guards and permission codes before relying on an endpoint contract.

## Database and migrations

Prisma schema and migration history are maintained under `prisma/`. Review the schema and existing migrations before proposing data-model changes. A code change that requires a migration must include migration review, tests and updated database documentation.

**Do not run migrations against production, reset databases, reseed privileged accounts or perform destructive data operations without explicit project-owner approval and confirmation of the target environment.**

## Engineering and documentation rules

- Preserve existing functioning behavior; do not rebuild a capability solely because a portal view is incomplete.
- Member migration is an existing owner-confirmed functioning capability; verify and preserve it.
- Keep API contracts, schema documentation, security rules, workflows, tests and READMEs aligned with actual source.
- Update the central documentation and this README in the same PR as relevant implementation changes.
- Label source implementation, automated-test evidence, sandbox verification and production verification separately.
- Use feature branches and reviewable PRs; do not push directly to `main`.

## Deployment

Deployment is managed outside this repository's local development commands. Follow the controlled deployment and operations documentation and current project-owner instructions. Do not infer production environment values, perform deployments or change live configuration without approval.

## License

This repository is private project software. No license grant is implied by this README.

## Events & Activities

The registered `EventsModule` owns the shared Event and Activity domain. Both content kinds use the same lifecycle and operational services, with the `kind` field preserving their distinction. The module supports event/activity publishing, public-safe read projections, registration, attendance, venues, tasks, logistics, private event documents, certificates and operational reporting.

Public read endpoints are:

- `GET /public/events` — published upcoming records of both kinds.
- `GET /public/events/:slug` — public-safe published record detail.
- `GET /public/events/archive` — completed published records.

The public API exposes only the fields intended for public presentation. Participant, attendance, document and internal operational records remain behind authenticated and authorized workflows. The public website filters records by `kind` to keep Events and Activities in separate public sections.

The implementation is available on the draft [Events & Activities backend PR #19](https://github.com/hlestakovjames/kuhrsa-backend/pull/19). Backend CI passed on head `4b51e21355320f7c16a226c57f0033e4ff1c6557` ([run 47593602811](https://github.com/hlestakovjames/kuhrsa-backend/actions/runs/47593602811)); end-to-end runtime verification is a separate project-owner testing step. The branch has not been merged or deployed, and its migration has not been applied to a shared database.


### Events & Activities review controls

- Event notification delivery preserves a unique lifecycle deduplication key. A previously failed delivery can be atomically reclaimed for retry up to three total attempts; concurrent retries cannot both claim the same failed record. Pending records are not resent, and exhausted failures remain persisted for inspection.
- Event document visibility is separated: the existing generic document-view route exposes INTERNAL documents only; PARTICIPANTS and PUBLIC records have distinct permission identifiers and endpoints.
- The private quarantine-and-scan code path is implemented using the ClamAV adapter in `scanner/`; upload registration and download URL issuance fail closed unless the scanner is configured and returns a clean verdict. The scanner has not been deployed or runtime-verified, so document handling is not yet production-enabled.
- Document registration and certificate issue/revocation now commit their domain writes and audit records in one Prisma transaction. Document deletion commits its database/audit operation before R2 cleanup; a failed storage cleanup is reported as pending and cannot cause a database/audit failure to delete the object.
- Certificate permission definitions are not role grants. The deployment role matrix must explicitly grant `events.certificates.view`, `events.certificates.issue`, and `events.certificates.revoke` only to the approved event administration roles; document visibility permissions are separately scoped.

#### Intended permission grant matrix

The permission catalogue defines capabilities; it does not silently grant them. The intended least-privilege assignment is:

| Operational role | Certificate view | Certificate issue | Certificate revoke |
| --- | --- | --- | --- |
| Events lead / module administrator | Yes | Yes | Yes |
| Events coordinator / officer | Yes | Yes | No |
| Read-only reviewer / auditor | Yes | No | No |
| General member or unrelated staff role | No | No | No |

Map these capability sets to the actual KUHRSA role records through the existing role administration process after confirming the organization's role names. Do not grant certificate permissions globally or to all staff by default. Document visibility follows the same least-privilege principle: INTERNAL, PARTICIPANTS and PUBLIC access are separately permissioned.

- Document listing is scoped by visibility: `GET /events/:id/documents` is INTERNAL-only; `GET /events/:id/member-documents` requires the authenticated member's active registration and returns PARTICIPANTS documents; separately permissioned administrator routes list PARTICIPANTS and PUBLIC records. The public website can list PUBLIC documents through `GET /public/events/:slug/documents`.
- Participant and public download routes verify the matching visibility class and participant registration where applicable. They also pass through the same fail-closed malware-scanning gate; until the scanner is configured and operational, download URL issuance returns an error.


### Event document malware scanning

Event documents use a private quarantine-and-scan workflow backed by the ClamAV adapter in `scanner/`. The adapter is implemented and included in backend CI, but no scanner hosting platform has been selected or deployed. Do not introduce Render or paid hosting without separate approval. If/when an approved no-cost runtime is available, expose the scanner only over HTTPS and configure the same cryptographically random 32+ character secret in both services:

- `EVENT_DOCUMENT_SCANNER_URL`: scanner HTTPS base URL (the backend appends `/scan`).
- `EVENT_DOCUMENT_SCANNER_API_KEY`: bearer credential shared with the scanner's `SCANNER_API_KEY`.

The current draft storage adapter issues upload URLs only for private Cloudflare R2 quarantine keys. On registration it verifies the uploaded object's size/type, streams the bytes to ClamAV, and promotes only a clean result to a separate private approved-document key. Infected, unavailable or inconclusive scans are rejected; quarantine cleanup is attempted. Download URL issuance also re-scans the stored object, protecting legacy records and detecting out-of-band object changes. If scanner configuration or service availability is missing, uploads and downloads fail closed. **Storage decision:** Neon Object Storage is the approved target, but this branch has not yet been migrated from R2; do not configure Neon variables against this R2-specific implementation.

See [scanner/README.md](scanner/README.md) for container build, health checks and operational safeguards. Scanner configuration and a healthy ClamAV engine are required before enabling document handling in production. For the current R2-backed draft only, configure a private R2 lifecycle rule to expire only the `quarantine/` prefix after a short retention window (for example, 24 hours); do not apply that rule to approved `documents/` objects. This R2 guidance is transitional and must be replaced when the approved Neon Object Storage adapter is implemented.

## Centralized Resend sender routing

All backend email delivery must pass through `NotificationsService`; domain services must not call Resend directly or hardcode a From address. Workflows without a persisted `NotificationType` can use `sendEmailWithSender({ senderCategory, recipient, subject, html, text })`; the category is restricted to the five approved identities and sender resolution remains centralized. The service maps every current Prisma `NotificationType` explicitly:

| Notification type | Sender category |
|---|---|
| `MEMBER_WELCOME`, `MIGRATION_WELCOME` | `EMAIL_FROM_VERIFICATION` |
| `GENERAL_NOTICE` | `EMAIL_FROM_GENERAL` |
| `ACCOUNT_ACTIVATED`, `MEMBERSHIP_RENEWAL`, `PAYMENT_CONFIRMATION` | `EMAIL_FROM_NOTIFICATIONS` |
| `PASSWORD_RESET` | `EMAIL_FROM_SECURITY` |

The selected sender variable must be configured and non-blank. Missing configuration and unknown runtime notification types fail closed. No hardcoded sender fallback or legacy `EMAIL_FROM` fallback is permitted. Add a type to the exhaustive routing map and tests before introducing a new email workflow.

`MEMBER_WELCOME` and `MIGRATION_WELCOME` use the verification sender because these messages carry the membership activation entry point. The membership-owned `resendActivation()` path now calls `sendMemberWelcome()` for manual-entry members and `sendMigrationWelcome()` for migration-import/manual members after the existing activation-state transaction succeeds. It invokes the migration helper with email enabled and SMS disabled for the resend, and returns `activationGenerated` separately from email delivery status, so token regeneration is not misreported as successful delivery. The migration helper's existing default email+SMS behavior remains unchanged for other callers. Membership continues to own token creation, expiry, invalidation, eligibility and audit behavior; Notifications supplies the existing sender and delivery helpers without creating a second token lifecycle. `EMAIL_FROM_SUPPORT` is available through `sendEmailWithSender({ senderCategory: 'SUPPORT', ... })` for the support workflow owner to connect. `EMAIL_REPLY_TO_SUPPORT` remains optional and is not wired until a monitored support reply path exists. The current `PASSWORD_RESET` type maps to the security sender, but an operational password-reset workflow has not been established in the inspected auth controller/service.

Keep the approved variable names unchanged. Production deployment values and live Resend delivery must be verified separately.


### Public registration verification email

After the existing `POST /auth/register` transaction commits a new registration, the AuthService invokes the shared member welcome notification. The existing activation instructions are delivered through `MEMBER_WELCOME`, which is centrally routed to `EMAIL_FROM_VERIFICATION`. The notification service accepts `REGISTRATION` as a valid source for this same existing template and delivery path.

This is notification wiring only. The registration duplicate/identity checks, first-time-versus-existing-member decision, pending status, membership approval, activation eligibility and activation mechanism are unchanged. The email links directly to the activation mode embedded in the login page (`/login?mode=activate`). The portal login page reads this query parameter and opens the existing activation flow. `FRONTEND_URL` must point to the deployed member portal origin, not the public website. This changes navigation only; it does not create a new token, verification endpoint or parallel activation workflow.

Registration remains committed if email delivery fails. The API response reports `notificationDelivery.email.status` as `SENT`, `FAILED` or `UNKNOWN`; provider failures remain recorded against the notification when the notification record is created. No SMS is sent by this public registration email path.


## Member portal notifications and email delivery

The centralized NotificationsService supports dual delivery for the implemented member-notification paths:

- `createMemberInAppNotification()` persists the member's `IN_APP` notification first, then creates and sends an `EMAIL` counterpart through the existing Resend integration when the member has an email address.
- Account activation and payment confirmation use this shared path.
- Event lifecycle updates are persisted to the member inbox as well as delivered through the existing deduplicated email path.
- The in-app record stores plain-text message content. `GET /notifications/me` returns that content as `message` without exposing raw metadata or HTML.
- Email delivery failures do not roll back or hide the portal notification. Provider failures are tracked on the email record; email queueing errors are logged separately.
- Members without an email address still receive the portal notification.

The existing member inbox routes (`GET /notifications/me`, `GET /notifications/me/unread-count`, `PATCH /notifications/me/:id/read`, and `PATCH /notifications/me/read-all`) remain scoped to the authenticated user's organization and linked user/member identity. New notification workflows should use the central NotificationsService and explicitly choose whether email is required; do not call Resend directly or hardcode sender addresses.
