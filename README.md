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
- CMS page workflow and media library (Neon Object Storage)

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

The application defaults to port `3001` when `PORT` is not supplied. In production, CORS allowlisting is controlled by `FRONTEND_URL`, `PORTAL_URL` and `ELECTION_PORTAL_URL` in `src/main.ts`. The intended origins are `https://kuhrsa.nexushubgroup.co.ke`, `https://portal.kuhrsa.nexushubgroup.co.ke` and `https://election.kuhrsa.nexushubgroup.co.ke`; keep the API host itself out of the browser-origin allowlist.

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

## Centralized Resend sender routing

All backend email delivery must pass through `NotificationsService`; domain services must not call Resend directly or hardcode a From address. Workflows without a persisted `NotificationType` can use `sendEmailWithSender({ senderCategory, recipient, subject, html, text })`; the category is restricted to the five approved identities and sender resolution remains centralized. The service maps every persisted `NotificationType` to an explicit sender category before dispatch:

| Notification type | Sender category |
|---|---|
| `MEMBER_WELCOME`, `MIGRATION_WELCOME` | `EMAIL_FROM_VERIFICATION` |
| `GENERAL_NOTICE` | `EMAIL_FROM_GENERAL` |
| `ACCOUNT_ACTIVATED`, `MEMBERSHIP_RENEWAL`, `PAYMENT_CONFIRMATION` | `EMAIL_FROM_NOTIFICATIONS` |
| `PASSWORD_RESET` | `EMAIL_FROM_SECURITY` |

The selected environment variable is required for that category. Missing or blank configuration fails closed; there are no hardcoded sender fallbacks and no fallback from security or operational messages to the general identity. An unmapped runtime notification type is rejected. When adding a notification type, update the exhaustive category map, add sender-routing tests for the intended business workflow, and update the central notification architecture/progress documentation in the same change.

The approved `EMAIL_FROM_VERIFICATION` and `EMAIL_FROM_SUPPORT` values remain configured in `.env.example`, but the current Prisma notification enum and inspected backend source do not yet contain a dedicated registration-verification or support-message delivery workflow. They are therefore not represented as active routes and must not be described as operational. Implement those workflows and their explicit sender-category mappings before using either identity. `EMAIL_REPLY_TO_SUPPORT` remains optional and is not currently passed to Resend because no support-message workflow or monitored reply path has been established.

The exact approved variable names are `EMAIL_FROM_GENERAL`, `EMAIL_FROM_VERIFICATION`, `EMAIL_FROM_NOTIFICATIONS`, `EMAIL_FROM_SECURITY`, `EMAIL_FROM_SUPPORT`, and optional `EMAIL_REPLY_TO_SUPPORT`. Do not rename them. Production values are configured separately in the deployment environment; this README and `.env.example` do not prove that live values are configured.


## Central Communication & Notifications

KUHRSA uses one shared NotificationsService for member-facing in-app notifications and email delivery. Domain modules persist in-app notifications first, then send an email counterpart through the existing central Resend integration. Email failure does not remove an already-created portal notification. Member inbox responses expose safe plain-text message content only; raw metadata, provider details and email HTML are not returned.

The service provides organization-scoped notification administration, member inbox/unread counts, read and read-all actions, delivery status and retry handling. Email sender identities are centrally selected from the approved `EMAIL_FROM_GENERAL`, `EMAIL_FROM_VERIFICATION`, `EMAIL_FROM_NOTIFICATIONS`, `EMAIL_FROM_SECURITY` and `EMAIL_FROM_SUPPORT` settings. Missing sender configuration fails closed. No domain module should hardcode a From address or create its own Resend integration.

Public registration sends the existing activation welcome message after its registration transaction commits. Existing activation eligibility, identity checks and activation decisions remain unchanged. The existing membership resend action reports email delivery separately from regenerated activation credentials; migrated-member resend uses the verification email channel without sending SMS.

Event lifecycle notifications use a persisted deduplication key to prevent duplicate deliveries during retries. The central service remains the single notification entry point for future KUHRSA modules.


## Member messaging

The Messages module provides authenticated member conversations with the KUHRSA team. Conversations and messages are persisted in PostgreSQL; member queries are constrained to the authenticated user's linked member record and organization. Administrative inbox operations require the existing `communication.messages.view` or `communication.messages.manage` permissions and are organization-scoped.

Staff replies are persisted before the central NotificationsService is asked to create the member's in-app notification and email counterpart. A notification failure does not roll back or erase the message. The messaging schema change is delivered as the additive migration `20261206120000_add_member_messaging`; it must be applied to each target database through the approved migration process before the new API is deployed there. Do not apply it to production without explicit project-owner approval.


## Member Support Cases

The Support module builds structured case management on the existing Conversation and Message records. Each member request receives a unique reference, category, priority and lifecycle status, while its replies remain in the linked private conversation thread.

Member endpoints derive the user, organization and linked member identity from the authenticated request. Staff endpoints use the existing `communication.member_communications.view` and `communication.member_communications.manage` permissions and enforce organization scope. Staff replies are persisted before the central `NotificationsService.createMemberInAppNotification` path creates the member's in-app notification and email counterpart; notification delivery failure does not discard the support reply.

The additive Prisma migration is `20261206160000_add_support_cases`. It creates the SupportCase table and category/priority/status enums, linked to the existing member, organization and conversation records. It does not modify existing conversations, messages, notification history, membership or finance records. Apply the migration to each target database through the approved deployment process; this code change does not apply it to production.


## Member Feedback

The Feedback module provides a persisted member feedback workflow. Member requests are scoped to the authenticated linked member and organization. Administration reads and updates feedback using the existing `communication.member_communications.view` and `communication.member_communications.manage` permissions. Staff responses are saved before the central NotificationsService is invoked to notify the member; notification failure does not discard feedback or its response.

The additive Prisma migration is `20261206180000_add_member_feedback`. It creates feedback category/status enums and the MemberFeedback table, linked to existing organization and member records. This source change does not apply the migration to any database.


## CMS page-draft foundation

The initial CMS increment adds organization-scoped website page drafts through the authenticated `/cms/pages` API. It reuses the existing `content.pages.view` and `content.pages.manage` permissions and records page revisions and audit events. Page sections are stored as structured JSON objects; slugs are unique within an organization. Drafts can be listed, read, created, edited and archived.

Migration: `20261217170000_cms_page_foundation`. The migration is additive and is not applied to any database by this source change. This first increment does not include approval, scheduling, publication, public read endpoints, article/announcement management, media storage or frontend API integration. Do not treat the CMS as operational end to end until those later increments and acceptance checks are complete.

## CMS page editorial workflow

The CMS page slice includes organization-scoped page drafts and revision history, plus a review/publishing workflow under active review in dependent pull requests. The workflow supports submission, revision-bound review decisions, expiring private previews and explicit publication. Public preview responses are no-store/noindex; public reads return only the revision pinned at publication.

Relevant endpoints and lifecycle are documented in the central [CMS page workflow API contract](https://github.com/hlestakovjames/kuhrsa-documentation/blob/main/06-api-documentation/cms-page-workflow.md). The migration is committed in a feature branch and has not been applied. Do not treat the CMS as production-operational until the dependent PRs are accepted, migrated under owner authorization and runtime-verified.


## CMS media library and page imagery

The CMS media API is organization-scoped and protected by `content.media.view` and `content.media.manage`. It creates short-lived upload authorizations for JPEG, PNG, WebP and AVIF images (maximum 12 MB), verifies the uploaded object and image signature, stores metadata and publishes approved assets to the public-read media bucket.

Neon Object Storage is used through the existing S3-compatible endpoint and credentials. The private `kuhrsa-media-staging` bucket holds unpublished uploads; the public-read `kuhrsa-public-media` bucket holds approved published images. The existing `kuhrsa-attachments` bucket remains separate for private attachments. Do not put credentials in source control or expose the storage secret to browser code.

Routes: `GET /cms/media`, `POST /cms/media/upload-intent`, `POST /cms/media/:id/complete`, `PATCH /cms/media/:id`, `POST /cms/media/:id/publish` and `DELETE /cms/media/:id`. Uploads use a short-lived presigned PUT URL; metadata and publication remain backend-controlled. Before issuing the first upload URL, the backend ensures that the private staging bucket has a restricted CORS rule for the KUHRSA portal production origin, local development and the current feature-preview alias. Archived media is hidden from the library; immutable public objects are retained because published page revisions may still reference them.

CMS pages support a page-specific hero image and optional image on each structured section. Only root-relative local image paths or URLs in the configured Neon public-media bucket are accepted. Apply the included Prisma migrations before enabling the endpoints in production. Public image delivery should use the frontend's image optimization/CDN layer.
