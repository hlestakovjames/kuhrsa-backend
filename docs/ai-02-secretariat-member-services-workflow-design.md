# AI-02 Secretariat & Member Services Workflow Design — Proposal

**Owner:** KUHRSA-AI-02 — Membership, Governance & Member Administration  
**Status:** Design proposal only; not an approved policy or frozen API contract.  
**Source checkpoint:** Portal `main` `8dac29dfbe7f0321d816af780c36d9f790ee0f40`; backend AI-02 branch `b5b2ee48d0b494d5f3a8cbd39042576ddaea3865`.  
**Related audit:** `docs/ai-02-portal-end-to-end-cross-check-2026-12-04.md` in the central documentation PR branch.

## 1. Purpose

The portal currently presents Secretariat and Member Services workspaces, but these screens are mock-only. This document proposes a safe path from the existing UI to persisted workflows while preserving ownership boundaries and making unresolved business rules explicit.

No Prisma models, controllers, migrations, permissions or runtime behavior are introduced by this document.

## 2. Confirmed source gaps

### Secretariat

The portal's `AdministrationSecretariatWorkspace` uses local synthetic arrays for correspondence, letters, notices, requests and document indexes. It has no API client. Backend `AppModule` does not register a Secretariat module, and the inspected Prisma schema contains no dedicated correspondence or secretariat-request records.

### Member Services

The portal's `MemberServicesWorkspace` imports `memberServicesMock`. Its request form consists of non-interactive display elements and its submit button has no handler. Backend `AppModule` does not register a Member Services module; no service request/case persistence model or API was found.

## 3. Ownership boundaries

| Concern | Accountable owner | AI-02 integration responsibility |
|---|---|---|
| Member identity, member number, category, membership lifecycle and eligibility | AI-02 Membership | Resolve authenticated member identity from server-side context; never accept a client-supplied member identity as authority. |
| Governance positions, assignments, committees, meeting records, minutes and resolutions | AI-02 Governance | Link to canonical governance records; do not create duplicate meeting/minutes/resolution records in Secretariat. |
| Secretariat correspondence register, routing, official letter workflow and secretariat case coordination | AI-02 Secretariat | Own workflow metadata and authorized state transitions once scope is approved. |
| Member service catalogue and member request/case lifecycle | AI-02 Member Services | Own request/case records, routing and member/staff visibility once policy is approved. |
| Email/SMS/push delivery and notification inbox | AI-03 Notifications | AI-02 emits approved notification requests/events; it does not implement a competing delivery service. |
| File/object storage, shared document/resource repository, retention infrastructure | AI-03 Resources/Documents | AI-02 stores references and access metadata only, subject to approved file-access policy. |
| Finance charges, payments, refunds and financial adjustments | AI-03 Finance | Service request may reference a Finance record but cannot mutate or duplicate it. |
| Authentication, organization scope, role/permission primitives, audit infrastructure, event transport | AI-01 Shared Platform | Consume canonical guards, claims, audit/event conventions and service contracts. |

## 4. Member Services — proposed workflow

### 4.1 Candidate domain records

These are conceptual records, not finalized Prisma model names:

- **ServiceDefinition:** organization-scoped service catalogue entry, title, description, category, availability status, audience, required form schema/version and responsible team.
- **ServiceRequest:** immutable requester/member and organization association, public reference, service definition/version, subject, description, submitted timestamp, current status, priority, assigned team/user and closure metadata.
- **ServiceRequestActivity:** append-only timeline of status changes, assignment, staff response, member response, escalation and administrative decisions.
- **ServiceRequestAttachment:** reference to an AI-03 managed file object, with access classification and uploader metadata. Do not store raw file bytes in the request record.
- **ServiceRequestComment:** member/staff message with author, visibility and timestamp, if the Project Owner approves conversational case handling.

Avoid creating a duplicate Member or User identity record.

### 4.2 Candidate state model

Potential states for review:

`DRAFT → SUBMITTED → RECEIVED → IN_REVIEW → IN_PROGRESS`

Possible branches include `WAITING_FOR_MEMBER`, `WAITING_FOR_EXTERNAL_PARTY`, `RESOLVED`, `REJECTED`, `WITHDRAWN` and `CLOSED`.

The final states, allowed transitions, reopen behavior and who may perform each transition require Project Owner approval. Do not implement a free-form status update endpoint. Each transition should be validated against a transition matrix and recorded as an auditable activity.

### 4.3 Minimum proposed controls

- Derive requester member ID and organization ID from the authenticated server-side principal.
- Member read access is limited to their own requests; staff access is limited by organization and explicit service/request permissions.
- Assignment, reassignment, escalation, rejection and closure require explicit permissions and auditable actor/reason metadata.
- Do not expose internal staff-only notes to members.
- Validate service availability and request form version on submission.
- Rate-limit submission and attachment operations; validate attachment type/size through the shared file service.
- Use opaque public references; do not expose sequential database IDs.
- Idempotency should prevent duplicate request creation on client retries.
- Notifications are emitted through AI-03's approved delivery interface after the transaction commits.
- Member service requests must not imply membership activation, financial settlement or eligibility.

### 4.4 Membership-aware service catalogue and limited access

The Member Services catalogue must support service-by-service eligibility. Membership expiry must not automatically hide every service or permit every service.

Proposed access classifications (names are conceptual until the API/data contract is approved):

| Classification | Access intent |
|---|---|
| `PUBLIC` | Public guidance/catalogue; no authenticated membership entitlement |
| `ACCOUNT_SUPPORT` | Authenticated account, registration, verification and renewal support; no current paid period required |
| `LIMITED_FORMER_MEMBER` | Selected services available to a member after non-renewal, only within an approved lapse-age window |
| `CURRENT_MEMBER` | Requires a current active membership period |
| `STAFF_ONLY` | Controlled by AI-01 staff permissions and assignment scope |

The catalogue should expose a safe eligibility result for each service (available, unavailable, or review required) and a clear next step such as renew membership or contact the Secretariat. The backend must enforce the rule; hiding or disabling a portal button is not security.

A former member's limited-access entitlement must not restore voting, elective candidacy, current-member benefits or staff access. Existing requests should remain visible to the requester under the approved privacy rules after expiry; new submissions and restricted fulfilment must be re-evaluated at the point of action.

The Project Owner has decided that the lapse threshold, limited-access window duration and per-service access classifications must be **administrator-configurable**, not hard-coded. The lapse-age calculation uses the authoritative membership-period end instant and institutional calendar/time standard.

An organization-scoped configuration interface must allow an authorized administrator to:
1. Set the delay after membership-period expiry before limited-access rules begin.
2. Set the duration of the limited-access window.
3. Select which catalogue services are available under `LIMITED_FORMER_MEMBER`.
4. Review which services remain available after the limited-access window ends (public catalogue and account/renewal support remain the baseline).
5. Configure category-specific eligibility only where separately approved.

Configuration controls require an explicit AI-01 permission, input validation, confirmation for material changes, and an audit record containing actor, organization, timestamp, old/new values, effective time and configuration version. Access decisions must record the configuration version used. Changes apply from their effective time; historical decisions remain intact. Existing lapsed members are evaluated against the currently effective configuration when they next attempt a protected action.

No default number of days/months is set by this decision. The initial values, the exact service catalogue, alumni/lecturer distinctions and any exceptions still require Project Owner approval. Unclassified services fail closed for restricted actions and are flagged for policy review.

### 4.5 Candidate API surface

To be finalized with AI-01 API conventions:

- `GET /member-services/catalogue` — available services for authenticated audience.
- `POST /member-services/requests` — submit a request; requester identity derived server-side.
- `GET /member-services/requests/me` — member's own requests.
- `GET /member-services/requests/me/:id` — member-visible request detail/timeline.
- `GET /member-services/admin/requests` — permission-filtered staff queue.
- `GET /member-services/admin/requests/:id` — staff detail including permitted internal notes.
- `POST /member-services/admin/requests/:id/transitions` — validated state transition.
- `POST /member-services/admin/requests/:id/assignments` — assignment/reassignment.
- `POST /member-services/requests/:id/comments` — comments only if approved.

These are design examples, not agreed paths or frozen contracts. Request IDs must be organization-scoped in every query.

## 5. Secretariat — proposed workflow

### 5.1 Candidate domain records

- **CorrespondenceRecord:** organization, immutable reference, direction (incoming/outgoing), subject, sender/recipient descriptors, received/created dates, classification, current owner, status and closure metadata.
- **CorrespondenceActivity:** append-only assignment, review, approval, dispatch, delivery and closure timeline.
- **OfficialLetterRecord:** letter reference, subject, addressee, linked correspondence (optional), draft/review/approval/dispatch state, author and approver references.
- **SecretariatNoticeRecord:** internal notice metadata, target audience, publication/withdrawal state and links to approved content/notification services. This must not become a second general CMS or notification-delivery system.
- **SecretariatRequestRecord:** internal administrative request metadata only if it is distinct from member service requests. If the request is member-originated and service-oriented, use Member Services instead.
- **SecretariatAttachmentReference:** metadata/reference to AI-03-managed storage, not a separate file store.

Do not introduce a second canonical record for Governance meetings, agendas, minutes, resolutions or actions. Secretariat may coordinate circulation and retain correspondence references to those records.

### 5.2 Candidate correspondence lifecycle

Potential incoming route:

`RECEIVED → REGISTERED → CLASSIFIED → ASSIGNED → IN_REVIEW → ACTION_REQUIRED → CLOSED`

Potential outgoing route:

`DRAFT → IN_REVIEW → AWAITING_APPROVAL → APPROVED → DISPATCHED → DELIVERY_RECORDED → CLOSED`

Actual state names, approval/signatory authority, delegation, dispatch evidence and closure rules require Project Owner approval. Incoming and outgoing flows may need separate transition matrices.

### 5.3 Minimum proposed controls

- Organization-scoped immutable correspondence references with concurrency-safe allocation.
- Capture source, sender/recipient, timestamps, direction and classification; preserve original received dates and provenance.
- Restrict confidential correspondence and attachments using explicit permissions and audience classification.
- Separate author, reviewer, approver and dispatcher authority where policy requires.
- Record approvals, rejection reasons, dispatch method and delivery evidence as immutable activities.
- Corrections should append a correction/audit event; do not silently overwrite the historical register.
- Define retention, archival, legal hold and deletion rules before implementing attachment lifecycle.
- Use AI-03 shared storage and notification delivery contracts.
- Notices that are publicly published must use the approved content publishing owner/workflow; Secretariat owns only the approved secretariat record and authorization step.

### 5.4 Candidate API surface

To be finalized with AI-01 conventions:

- `GET /secretariat/correspondence` — permission-filtered register.
- `POST /secretariat/correspondence` — register incoming or create outgoing draft.
- `GET /secretariat/correspondence/:id` — authorized detail and activity history.
- `POST /secretariat/correspondence/:id/transitions` — validated lifecycle transition.
- `POST /secretariat/correspondence/:id/assignments` — authorized assignment.
- `GET /secretariat/letters` and `POST /secretariat/letters` — letter records/drafts.
- `GET /secretariat/notices` and `POST /secretariat/notices` — secretariat notice records, integrated with the approved publication service.

These are illustrative proposals only. Do not expose them as implemented routes.

## 6. Shared technical requirements

- Organization isolation must be enforced in backend queries and writes, not only in portal filters.
- Every mutation must use AI-01's canonical audit/event primitives once confirmed.
- State transitions must be transactional with activity/audit persistence.
- Use optimistic concurrency/version fields or equivalent conflict protection for concurrent case edits.
- Notifications and file storage must use AI-03-owned contracts.
- Avoid PII in logs, public references, URLs and error responses.
- Provide pagination, filtering and stable sorting for staff queues.
- Return explicit validation errors and use consistent DTO/response shapes.
- Tests should cover permission boundaries, cross-organization access denial, invalid transitions, duplicate retries, concurrency, activity ordering and attachment visibility.
- Portal screens must distinguish loading, empty, error and success states; remove synthetic records rather than silently falling back to fixtures when the API fails.

## 7. Project Owner decisions required before schema/API implementation

### Member Services

1. Which service categories are in scope at launch, and who owns the catalogue?
2. Which member categories may submit each service request? Are inactive/expired members allowed to submit any limited requests?
3. Which fields are mandatory, and which services require attachments?
4. Who may view, assign, reassign, comment, reject, resolve, close or reopen a request?
5. Are member-visible comments and staff-only notes both required?
6. What priority levels and response/resolution targets apply? Are SLAs enforceable or informational?
7. What escalation, withdrawal and reopening rules apply?
8. What retention period and attachment classification apply?

### Secretariat

1. Is correspondence management in scope for incoming and outgoing official communication only, or also internal memos?
2. Who may register, classify, assign, draft, review, approve, sign, dispatch and close correspondence?
3. Which positions/roles hold official signatory and delegated approval authority?
4. What is the reference-number format and reset/sequence policy?
5. What correspondence confidentiality classifications and access restrictions are required?
6. What dispatch channels and delivery evidence must be recorded?
7. Are notices internal-only, public, or both? Which publishing system owns public visibility?
8. What retention, archival, legal-hold and correction rules apply?
9. Confirm that meeting agendas, minutes, resolutions and actions remain canonical Governance records.

### Shared

1. Confirm the AI-01 organization scope, permission, audit and event conventions.
2. Confirm AI-03 file storage and notification contracts.
3. Confirm retention owner and approved attachment size/type controls.
4. Confirm which staff role groups and access grants are required; do not infer privileges from UI navigation.

## 8. Proposed implementation sequence

1. Project Owner approves service scope, role matrix, state transitions, retention and reference-number policies.
2. AI-01 confirms shared organization, authorization, audit and event conventions; AI-03 confirms storage and notification interfaces.
3. AI-02 freezes data dictionary, state-transition matrices, API contracts and threat model.
4. Implement Member Services backend models/services/controllers with unit and integration tests.
5. Connect member request submission, own-request list/detail/timeline and staff queue/actions in the portal.
6. Implement Secretariat correspondence register and workflow with permission-specific staff screens.
7. Connect letters and notices only after signatory and publishing boundaries are approved.
8. Add end-to-end acceptance tests in a non-production environment; remove mock fixtures only when the real workflows pass acceptance.

## 9. Explicit non-goals

This proposal does not authorize:
- changing membership eligibility, membership status or Finance settlement rules;
- creating a duplicate member/user directory, notification provider, file store, CMS or governance meeting system;
- automatically notifying members before AI-03 approves delivery contracts;
- inventing signatory authority, SLA durations, priority policy, retention periods or public notice policy;
- creating schema migrations, deploying services or modifying production data.
