# AI-02 Five-Module Requirements and Dependency Matrix

**Status:** Working decomposition for coordination — not a frozen product specification  
**Owner:** KUHRSA-AI-02  
**Date:** 2026-12-04  
**Change class:** Documentation only

## 1. Purpose

Translate AI-02's five assigned domains into bounded work packages, identify reusable backend foundations, expose cross-agent dependencies, and separate implementation-ready work from decisions requiring Project Owner approval.

AI-02 owns exactly:
1. Membership Management
2. Governance & Leadership
3. Secretariat
4. Elections Management
5. Member Services

This document does not transfer ownership of shared platform, finance, notification delivery, event management, reporting infrastructure, document storage infrastructure or ICT operations.

## 2. Responsibility boundary

| Capability | Accountable owner | AI-02 integration responsibility |
|---|---|---|
| Member identity, category, status, membership periods, activation workflow | AI-02 | Implement and maintain domain truth |
| Eligibility policy and decisions | AI-02 | Implement after policy approval |
| Positions, terms, assignments, governance workflow | AI-02 | Implement and enforce approved rules |
| Election lifecycle, candidate/voter eligibility, election records | AI-02 | Implement domain workflows; coordinate ballot security |
| Secretariat correspondence, meetings, resolutions and tasks | AI-02 | Implement domain records/workflows after requirements approval |
| Member service catalogue, requests and cases | AI-02 | Implement domain records/workflows after requirements approval |
| Authentication, sessions, global roles/permissions, shared audit, service keys, event infrastructure | AI-01 | Consume agreed contracts; do not create competing systems |
| Fees, charges, payment processing, allocation, settlement, receipts, reconciliation, refunds | AI-03 | Consume Finance's authoritative settlement/authorization contract |
| Notification delivery and provider integrations | AI-03 (per project ownership allocation) | Emit/request notifications through agreed shared interface |
| Events and event subscriptions/finance | AI-03 | Link member/governance workflows where approved; do not duplicate |
| Resource/document storage infrastructure | AI-03 | Define domain metadata and access rules; consume storage contract |
| Reports/export infrastructure | Shared existing ReportsModule; ownership/contract to confirm with AI-01 | Supply domain data or reports through agreed interface |
| Database/API conventions and cross-service integration patterns | AI-01 | Follow agreed conventions |

If the project owner has revised any cross-agent ownership since the current assignment, that revision must be explicitly confirmed before implementation.

## 3. Existing backend baseline

Source-level review of the current AI-02 branch found these reusable modules registered in `AppModule`:

- `MembersModule`
- `GovernanceModule`
- `MigrationsModule`
- `NotificationsModule`
- `ReportsModule`

The application also registers authentication, users, roles, permissions, dashboard, health and finance modules.

No dedicated `ElectionsModule`, `SecretariatModule` or `MemberServicesModule` was identified in the inspected backend branch. The schema contains member, membership-period, position, term, assignment, finance, notification and audit records. No dedicated correspondence/meeting/case/service-request domain records were identified in the inspected schema.

This is a source audit, not a runtime, production database or frontend audit. It does not establish what may exist in the portal or public frontend repositories.

## 4. Five-module requirements and delivery matrix

### 4.1 Membership Management

**Purpose:** Maintain the authoritative member identity and membership lifecycle from registration/import through verification, activation, renewal, expiry and archival.

**AI-02 scope**
- Registration and member profile lifecycle for Students, Alumni and Lecturers.
- Identity and category validation; member number allocation; duplicate detection.
- Verification workflow and controlled correction of member data.
- Membership period lifecycle: creation, activation, renewal, expiry and history.
- Existing-member migration/import integration and reconciliation support.
- Member card data and membership status representation; QR payload must be opaque and resolve through an authorized endpoint.
- Shared membership eligibility evaluator.
- Membership administration actions and audit trail.

**Inputs/dependencies**
- AI-01: auth/session, permissions, audit, tenant scoping, service identity, API/error conventions, file-storage access pattern.
- AI-03: fee schedules, initial charge creation, full-settlement authorization, reversals and renewal settlement contract.
- AI-03: notification delivery interface.
- Project Owner: confirmation of policy details listed in Section 6.

**Authoritative records**
- Existing `Member`, `User`, `MemberActivation`, `MembershipPeriod` and migration records, with any new verification/eligibility records proposed separately.
- Finance charge/payment records remain AI-03-owned; do not mirror them as a second financial ledger.

**Acceptance criteria**
- Registration cannot activate a member without required verification and Finance authorization.
- Initial required fees are settled in full under Finance's authoritative contract; partial settlement is not activation.
- Membership period and member/account state transitions are consistent and auditable.
- Renewal and expiry are idempotent and timezone-aware.
- Student maximum four-year entitlement and alumni graduation confirmation are enforced only using approved, verifiable source facts.
- Imported records preserve provenance and do not bypass approval/activation controls.
- No QR code exposes internal IDs or personal information.

**Can proceed now:** source-level characterization, test design, state-transition documentation, DTO/service design that does not freeze cross-agent contracts.

**Blocked before implementation:** Finance contract freeze; AI-01 shared conventions; approved cohort/graduation evidence and calendar rules; confirmation of legacy/manual activation behavior.

### 4.2 Governance & Leadership

**Purpose:** Manage official positions, leadership terms, appointment/election outcomes, assignment lifecycle and governance visibility.

**AI-02 scope**
- Position catalogue and controlled configuration.
- Leadership terms and dates.
- Position assignment creation, approval, activation, end, revocation and history.
- Elective-versus-appointed selection method and approved eligibility checks.
- Separation between constitutional leadership authority and privileged system administration.
- Leadership profile/display data for authorized public/member views.
- Governance decision and assignment audit trail.

**Inputs/dependencies**
- AI-01: authorization and role/permission assignment safeguards; shared audit; tenant scoping.
- Elections domain (AI-02): certified election outcome input for elective appointments.
- Project Owner: approved position-by-position classification, appointment authority, eligibility criteria and term rules.
- Membership domain (AI-02): current member eligibility decisions.

**Authoritative records**
- Existing `Position`, `Term`, `PositionAssignment`, `PositionAssignmentRole`.
- Election results should be linked by stable election/result references, not recreated as manual ballot data in Governance.
- Do not grant protected system roles through ordinary governance appointments.

**Acceptance criteria**
- No position is treated as elective/appointed based on its name or an inferred vice prefix.
- Elective assignment requires a certified election outcome and approved eligibility.
- Appointed assignment follows an explicit authority/approval path.
- Eligibility is revalidated when a pending assignment becomes active.
- Assignment dates must fit the term and position rules.
- Governance roles cannot grant System Owner, Super Admin or other protected platform permissions.
- All consequential changes are auditable.

**Can proceed now:** audit current governance methods, tests around existing transitions, design the position policy matrix as a proposal.

**Blocked before implementation:** owner-approved classification of every configured position; AI-01 review of role/permission boundary; election-to-governance handoff contract.

### 4.3 Secretariat

**Purpose:** Provide an accountable operational workspace for official organizational administration.

**Candidate workflows (not yet confirmed as first-release scope)**
- Incoming and outgoing correspondence register.
- Meeting planning, agenda, attendance, minutes and resolutions.
- Official letters/certificates and controlled issuance register.
- Secretariat task assignment, deadlines, status, escalation and completion.
- Controlled access to official records and search/history.
- Follow-up tracking for decisions and resolutions.

**Inputs/dependencies**
- AI-01: staff permissions, audit, tenant scope, file authorization and API conventions.
- AI-03: document storage infrastructure and notification delivery contract (domain records and access policy remain AI-02).
- Governance: authorized office-holder/committee references.
- Project Owner/Secretariat: required workflows, records, retention, approval/signature rules, confidentiality classifications and access roles.

**Authoritative records**
- Proposed AI-02-owned correspondence, meeting, resolution, task and issuance metadata.
- File bytes/storage lifecycle use AI-03's approved storage interface; AI-02 owns domain metadata, access policy and business workflow.
- Governance assignments remain the source of office-holder/term facts.

**Acceptance criteria**
- Every record has organization scope, creator, timestamps, lifecycle state and audit history.
- Confidential records are accessible only to specifically authorized roles/assignees.
- Meeting attendance and resolutions have traceable provenance and version/history rules.
- Official documents have approved templates, numbering and authorized sign-off where required.
- Storage/notification failure does not silently lose the underlying Secretariat record.
- Retention, correction and archival follow approved records policy.

**Can proceed now:** workflow discovery checklist, threat/privacy model, draft lifecycle diagrams.

**Blocked before implementation:** Secretariat owner confirms minimum viable workflows, records retention, classification, signatories, approvals and staff roles; AI-01/AI-03 confirm storage/auth/audit interfaces.

### 4.4 Elections Management

**Purpose:** Manage a verifiable election lifecycle while preserving voter privacy, ballot integrity, eligibility enforcement and independent result certification.

**Candidate lifecycle**
1. Election creation and configuration.
2. Election committee/official assignment.
3. Position and term scope selection.
4. Candidate application window and submission.
5. Candidate eligibility review and approval/rejection.
6. Voter eligibility cutoff and frozen voter-roll snapshot.
7. Voting window and authenticated ballot authorization.
8. Ballot submission with duplicate-vote prevention.
9. Close, tally, reconciliation and exception handling.
10. Result review, certification, publication and governance handoff.
11. Post-election audit, dispute/appeal and archival.

**Inputs/dependencies**
- AI-01: authentication, strong authorization, audit/event conventions, secure key/secrets handling, rate limiting and security review.
- Membership (AI-02): authoritative member status/period and eligibility evaluation.
- Governance (AI-02): approved elective position catalogue, terms and assignment handoff.
- Project Owner: election rules, committee authority, nomination requirements, voter-roll cutoff, ballot secrecy, tie/invalid vote rules, disputes, recount and certification authority.
- Security/privacy review: ballot secrecy, coercion resistance, tamper evidence, backups and incident procedures.

**Authoritative records**
- Proposed AI-02-owned Election, ElectionPosition, CandidateApplication, VoterRollSnapshot, VoterRollEntry, Ballot, Vote/Tally, Result, Certification and Dispute records.
- Exact schema and ballot architecture require a security design review before implementation.
- Governance assignments should consume certified results; they must not become the ballot store.

**Acceptance criteria**
- Only Students meeting approved active-membership criteria enter the eligible voter roll and contest elective executive positions.
- Vice/non-elective positions cannot be opened for voting.
- Voter roll snapshot is immutable/versioned with controlled correction procedure.
- A voter can cast no more than the allowed ballot count; retries are idempotent.
- Ballot secrecy is separated from voter identity and audit metadata.
- Administrators cannot silently alter submitted ballots or certified results.
- Counting, exceptions, recounts and certification are reproducible and auditable without revealing voter choices.
- Election close/certification/assignment handoff is authorized and versioned.

**Can proceed now:** requirements discovery, threat modelling, lifecycle and data-flow diagrams, test scenarios.

**Blocked before implementation:** complete election constitution/rules, approved position map, voter-roll policy, ballot secrecy/security architecture and AI-01 platform review. No live election data or ballot operation is authorized by this document.

### 4.5 Member Services

**Purpose:** Provide a controlled route for members to request assistance and track service outcomes without duplicating membership, finance or notification systems.

**Candidate workflows (not yet confirmed as first-release scope)**
- Service catalogue and eligibility/access requirements.
- Member request submission and acknowledgement.
- Categorization, assignment, priority and service-level target.
- Case status, internal notes and member-visible responses.
- Attachment references and protected access.
- Escalation, closure, reopening and feedback.
- Case history, reporting and audit.

**Inputs/dependencies**
- AI-01: authentication, member/staff permissions, audit, tenant isolation and file authorization.
- AI-03: document storage and notification delivery interfaces.
- Membership (AI-02): member identity/status and purpose-specific eligibility.
- Project Owner/service owners: service catalogue, eligible categories, inactive-member access, SLAs, escalation authority, privacy and retention.

**Authoritative records**
- Proposed AI-02-owned ServiceRequest, ServiceCategory, Assignment, StatusHistory, Response, InternalNote and AttachmentReference domain records.
- Do not duplicate member profiles, payments, notifications or file bytes.

**Acceptance criteria**
- Member sees only their own cases and permitted responses.
- Staff see cases only within their permission/assignment scope.
- Internal notes are never exposed as member-visible responses.
- Every state transition, reassignment and privileged read/change is auditable as required by policy.
- Attachment authorization is checked on every access, not only upload.
- Notification failures do not lose case state.
- Inactive/pending members receive only the explicitly approved support functions.

**Can proceed now:** case lifecycle proposal, role matrix proposal, privacy and abuse-case review.

**Blocked before implementation:** approved service catalogue and access tiers, SLA/retention rules, AI-01 authorization/audit, AI-03 storage/notification contracts.

## 5. Cross-module dependency graph

| Work package | Depends on | Provides |
|---|---|---|
| Membership | AI-01 shared platform; AI-03 Finance activation protocol | Member identity/status/period and eligibility decisions |
| Governance | Membership eligibility; AI-01 role safeguards | Positions, terms, assignments and authorized leadership |
| Elections | Membership eligibility; Governance position/term policy; AI-01 security | Certified election outcome for Governance |
| Secretariat | AI-01 access/audit; Governance references; AI-03 storage/notifications | Official operational records and decisions |
| Member Services | Membership eligibility; AI-01 access/audit; AI-03 storage/notifications | Member service cases and outcomes |

Recommended integration direction:
- Elections consumes membership eligibility and position configuration.
- Governance consumes certified election results or an approved appointment decision.
- Secretariat references members, office holders and decisions without owning those records.
- Member Services references member identity/status and requests storage/notification support without owning those systems.
- No module writes directly into another module's tables except through an agreed shared transaction boundary or internal API contract.

## 6. Project Owner decision register

These are explicit approval gates, not assumptions for developers to settle.

| ID | Decision required | Affected modules | Default until approved |
|---|---|---|---|
| PO-01 | Confirm each executive position as elective or appointed; explicitly include all vice positions | Governance, Elections | No automated classification or election opening |
| PO-02 | Confirm appointing authority and approval sequence for each appointed position | Governance | No automated appointment activation |
| PO-03 | Confirm election committee, nomination rules, election timetable, voter cutoff and post-snapshot status-change policy | Elections | No live voter roll or election |
| PO-04 | Confirm ballot secrecy, one-vote rule, tie/invalid ballot, recount, dispute and certification rules | Elections | No ballot implementation/production use |
| PO-05 | Confirm student four-year evidence source, start/end boundary and treatment of deferment/extension/re-entry | Membership, Elections | Do not infer entitlement from year-of-study alone |
| PO-06 | Confirm who verifies graduation and what evidence/status is authoritative for Alumni | Membership, Elections | No automatic Alumni approval from graduation year alone |
| PO-07 | Confirm whether good-standing/disciplinary conditions restrict candidacy, voting or services, including appeals | Membership, Governance, Elections | Do not add undocumented restrictions |
| PO-08 | Confirm inactive/pending member access and service catalogue/category eligibility | Member Services, Membership | Restricted account/activation support only as a proposal |
| PO-09 | Confirm Secretariat first-release workflows, signatories, record classifications, retention and staff roles | Secretariat | No schema or workflow implementation |
| PO-10 | Confirm Member Services catalogue, SLAs, escalation, retention and feedback rules | Member Services | No schema or workflow implementation |
| PO-11 | Confirm organizational timezone/calendar and membership period exact boundaries | Membership, Elections, Governance | Use injected clock in design; no server-local date assumptions |
| PO-12 | Approve any waiver/exception policy affecting membership activation | Membership, Finance | No waiver-based activation unless separately approved |

## 7. AI-01 / AI-03 technical contract register

| ID | Partner | Required confirmation | AI-02 rule until agreed |
|---|---|---|---|
| INT-01 | AI-01 | Authenticated internal service calls, service identity and key rotation | No private cross-service endpoint implementation |
| INT-02 | AI-01 | Shared permission naming, guards and protected-role constraints | No new global permissions or role mutation |
| INT-03 | AI-01 | Shared audit API/event conventions and sensitive-data policy | No parallel audit subsystem |
| INT-04 | AI-01 | Tenant-scoped repository/API patterns, DTO/error/version conventions | No frozen cross-module endpoint contract |
| INT-05 | AI-01 | Shared clock/timezone and event/outbox conventions | No independent event bus or local-time assumptions |
| INT-06 | AI-01 | Election-specific security review and secrets/key requirements | No ballot architecture implementation |
| INT-07 | AI-03 | Finance initial charge, full settlement, authorization, reversal and recovery contract | No payment-derived activation implementation against guessed APIs |
| INT-08 | AI-03 | Storage upload/download authorization, metadata, retention and malware-scanning contract | No direct object-store integration or public attachment URLs |
| INT-09 | AI-03 | Notification request/delivery contract and failure semantics | No duplicate notification delivery service |

## 8. Work classification

### Safe to continue independently (documentation/source-level or local isolated tests)
- Maintain the existing membership lifecycle and governance source audits.
- Add tests around existing documented behavior and regression safeguards that do not change policy.
- Draft member, election, Secretariat and Member Services state machines.
- Prepare data classification, threat models, privacy cases and acceptance tests.
- Identify existing frontend/backend contract mismatches through read-only inspection.
- Prepare proposed DTOs and schema alternatives clearly marked as unapproved.

### Requires partner review before implementation
- New internal APIs or service-to-service calls.
- Shared audit, permission, service-key, event, file-storage or notification integration.
- Finance-triggered activation and reversal handling.
- Election ballot security, audit and cryptographic design.
- Governance role assignment/permission mapping.

### Requires Project Owner approval before implementation
- Any constitutional eligibility interpretation not already explicit.
- Elective/appointed position map and appointment authorities.
- Voter-roll timing and ballot rules.
- Student duration evidence and exceptions; Alumni graduation verification.
- Standing/disciplinary disqualifications and appeals.
- Secretariat/Member Services workflow scope, access tiers, retention and SLAs.
- Waivers, breaking API changes, sensitive-data policy, production operations and migrations.

## 9. Delivery order

Recommended sequence, subject to the gates above:

1. **Membership baseline hardening:** close safe lifecycle gaps and regression tests; integrate Finance only after contract freeze.
2. **Shared eligibility evaluator:** pure deterministic policy engine, then action-specific checks.
3. **Governance enforcement:** position classification and assignment revalidation after policy approval.
4. **Election foundations:** requirements/security design first; then voter roll, candidate flow, ballot and certification.
5. **Secretariat and Member Services:** implement approved minimum workflows using shared access/storage/notification contracts.
6. **Cross-module integration:** end-to-end tests, tenant isolation, audit, recovery and failure-path verification.

This ordering is a dependency recommendation, not a claim that all modules must be completed serially. Independent design and test preparation can proceed in parallel.

## 10. Definition of done for every AI-02 module

A module is not complete merely because screens or CRUD endpoints exist. It must have:
- Approved scope and policy version.
- Clear authoritative data ownership and API contract.
- Tenant isolation and least-privilege authorization through AI-01 conventions.
- Validated lifecycle transitions and concurrency/idempotency handling.
- Audit coverage and privacy-safe outputs.
- Unit, integration, authorization and negative-path tests.
- Recovery behavior for partner-service failures.
- Documentation and operational handoff.
- Project Owner approval before merge/deploy/production data changes where required.

## 11. Immediate next actions

1. Send this matrix to AI-01 and AI-03 for boundary/contract review.
2. Request Project Owner decisions PO-01 through PO-12, prioritizing PO-01, PO-03, PO-05, PO-06, PO-09 and PO-10.
3. Continue independent work on membership lifecycle regression tests and draft workflow state machines while approvals are pending.
4. Do not introduce database migrations, public APIs, permissions or production changes from this matrix alone.

---
**AI-02 position:** Own the five domain workflows end-to-end, but consume shared platform and Finance capabilities from their designated owners. Keep policy choices explicit, versioned and approved before encoding them as enforcement.
