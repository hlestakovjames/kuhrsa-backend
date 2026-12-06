# AI-02 Design: Shared Membership Eligibility Service

**Status:** Design plus isolated pure evaluator implementation; integration and policy gates remain open  
**Owner:** KUHRSA-AI-02  
**Branch:** `ai-02/b0-membership-lifecycle-foundation`  
**Scope:** Membership Management, Governance & Leadership, Elections Management, Member Services  
**Change class:** Documentation only; no schema, API, runtime, or production changes

## 1. Purpose

Define one reusable, auditable way to evaluate whether a member is eligible for a particular action at a particular point in time. The service must prevent separate modules from implementing conflicting interpretations of membership validity.

The service evaluates membership-domain facts owned by AI-02. It does not calculate fees, process payments, infer financial settlement, grant permissions, or replace AI-01 authentication and authorization.

## 2. Existing source facts and limitations

The inspected backend schema currently provides:

- `Member.category`: `STUDENT`, `ALUMNI`, `LECTURER`.
- `Member.status`: `PENDING`, `ACTIVE`, `INACTIVE`, `SUSPENDED`, `ARCHIVED`.
- `Member.activationStatus`: `NOT_REQUIRED`, `PENDING`, `COMPLETED`, `EXPIRED`.
- Optional linked `User.status`: `ACTIVE`, `INACTIVE`, `SUSPENDED`, `LOCKED`.
- `MembershipPeriod.status`: `PENDING`, `ACTIVE`, `EXPIRED`, `CANCELLED`, with `startsAt` and `endsAt`.
- Separate compliance dimensions: `goodStandingStatus`, `financialStatus`, and `disciplinaryStatus`.
- `Member.yearOfStudy` and `graduationYear`; neither alone proves a four-year entitlement or verified graduation.
- `Position.isExecutive`; the current model has no elective-versus-appointed selection method.

Current limitations evidenced by the source audit:

1. Public registration creates a pending member, inactive user and pending period.
2. Ordinary admin-created member records do not consistently create a membership period.
3. Existing governance assignment creation does not centrally verify member category, activation, account status or current active period.
4. Election-specific candidate and voter-roll enforcement has not been identified in the inspected backend.
5. The existing position model cannot distinguish an elected position from an appointed one.
6. No dedicated Secretariat or Member Services domain models/modules were identified in the inspected backend.

The design below addresses these gaps conceptually. It does not claim those capabilities already exist.

## 3. Ownership boundaries

### AI-02 — membership and eligibility authority

AI-02 owns:
- Member identity and category facts.
- Registration verification and activation lifecycle.
- Membership-period creation, renewal, expiry and status.
- Graduation verification evidence/status once an approved workflow and data model exist.
- Membership eligibility evaluation and stable reason codes.
- Election-specific eligibility decisions that consume approved governance/election policy.
- Secretariat and Member Services domain eligibility rules, subject to approved requirements.

### AI-03 — financial authority

AI-03 owns fee definitions/schedules, charges, payment processing, allocations, receipts, reconciliation, refunds and settlement truth.

Eligibility must **not** query payment-provider state, infer payment from a browser redirect, or treat `Member.financialStatus` as proof of settlement. AI-02 may activate a member only after the agreed Finance authorization/settlement protocol has succeeded and all other membership requirements are met. The authoritative Finance integration contract remains subject to AI-01/AI-03 review and Project Owner approval.

### AI-01 — platform authority

AI-01 owns shared authentication/session, global roles and permissions, shared audit conventions, service authentication/key management and shared event infrastructure. Eligibility decisions do not themselves grant API permissions or administrative roles.

## 4. Evaluation contract (proposed)

Conceptual operation:

```ts
evaluateEligibility({
  organizationId,
  memberId,
  purpose,
  evaluatedAt,
  context
}): EligibilityDecision
```

The final DTO and endpoint/service boundary must follow AI-01 conventions and be agreed before implementation.

A decision should contain:
- `eligible: boolean`
- `purpose`
- `evaluatedAt` (server-generated timestamp)
- `policyVersion`
- `reasonCodes: string[]` (stable machine-readable codes)
- `decisionReference` (trace/audit correlation identifier)
- optional, purpose-limited safe explanation for the caller

Do not expose internal verification notes, disciplinary case details, financial records, identity documents or other sensitive evidence in a general eligibility response.

The evaluator must be deterministic for the same policy version, source snapshot and evaluation time. Missing or inconsistent required facts fail closed for protected actions and return an explicit reason code; they must not silently default to eligible.

## 5. Shared membership-validity predicate

For ordinary member actions that require active membership, the proposed baseline predicate is:

1. Member exists and belongs to the requested organization.
2. Member status is `ACTIVE`.
3. Activation status is `COMPLETED`, except a narrowly defined and owner-approved legacy case where activation is genuinely not required.
4. If a linked user account exists and the action requires authenticated member access, user status is `ACTIVE`.
5. At the evaluation instant, there is a membership period whose status is `ACTIVE`, with `startsAt <= evaluatedAt < endsAt`.
6. There is no conflicting or overlapping active period for the same membership entitlement; conflicts produce a review-required decision rather than selecting an arbitrary row.

Use a half-open interval `[startsAt, endsAt)` to avoid double-validity at adjacent period boundaries. This aligns with existing governance date filters that use `endsAt > now`. The authoritative calendar/timezone and boundary policy must be standardized before implementation.

A member with no linked user account may still exist as an imported/administrative record. Whether such a record qualifies for any particular offline governance or service workflow is purpose-specific and must not be inferred from this baseline.

## 6. Purpose-specific policies

### 6.1 General active membership

Use the shared membership-validity predicate. This decision is suitable for member-only features, but it is not an authorization grant by itself.

### 6.2 Voting eligibility

Approved baseline policy:
- Only members in category `STUDENT` may vote.
- The student must satisfy the shared active-membership predicate at the election's defined eligibility checkpoint.
- A voter roll must be snapshotted and versioned for each election, with an auditable inclusion/exclusion reason.
- Ballot authorization must confirm the voter belongs to that frozen roll and has not already cast a ballot under the election's one-person/one-vote rule.

The Project Owner/election policy must still define the exact voter-roll cutoff, treatment of suspensions or status changes after snapshot, and exceptional corrections to a frozen roll.

### 6.3 Elective candidacy

Approved baseline policy:
- Only students may hold elective executive positions.
- A candidate must satisfy the shared active-membership predicate at application and again at the approved final eligibility checkpoint before ballot publication/certification.
- The target position must be explicitly classified as `ELECTIVE`; current `isExecutive` is not sufficient.
- Any additional standing, academic-year, prior-service, nomination or disqualification criteria require explicit constitutional/Project Owner approval before being enforced.

### 6.4 Appointed / non-elective positions

Approved baseline fact: vice positions are non-elective/appointed, not elected.

The service must distinguish appointment eligibility from election eligibility. Do not apply the student-only elective rule automatically to appointed roles. The eligible categories, appointing authority, required approval, term constraints and any qualification criteria for each appointed position require Project Owner confirmation.

The position model needs an approved selection-method concept (for example `ELECTIVE` / `APPOINTED`) before automated enforcement can be safely implemented. This is a schema/API change and is not included in this documentation-only step.

### 6.5 Member Services — service-by-service access after non-renewal

**Important source-code finding:** the current pure evaluator treats `MEMBER_SERVICE` like the other protected purposes and applies the full active-membership predicate. It therefore does **not yet implement limited service access for expired/non-renewed members**. The Member Services backend itself is also not yet implemented; its portal workspace is currently mock-only.

The target design must avoid a single all-or-nothing switch. Each catalogue service should carry an explicit, owner-approved membership access rule, evaluated at request submission and again before any restricted fulfilment:

- `PUBLIC`: public catalogue/guidance; no member entitlement required.
- `ACCOUNT_SUPPORT`: authenticated account, registration, verification and renewal assistance; does not require a current paid membership period.
- `LIMITED_FORMER_MEMBER`: available to an authenticated member whose prior membership has lapsed, subject to the approved lapse-age window and any service-specific conditions.
- `CURRENT_MEMBER`: requires the shared active-membership predicate.
- `STAFF_ONLY`: staff access is controlled by AI-01 permissions and assigned scope, never by member entitlement.

The catalogue rule must be stored/configured per service, not inferred from the service title or UI. A limited former-member entitlement must not restore voting, elective candidacy, member-only benefits or any other current-membership privilege.

**Lapse-duration rule — Project Owner decision:** the limited-access period is **administrator-configurable**, not a fixed hard-coded duration. Authorized administrators must be able to configure (a) how long after the authoritative membership-period end the limited-access rules begin, (b) how long the limited-access window lasts, and (c) which individual catalogue services are available during that window. The system calculates elapsed time from the authoritative membership-period end instant using the institutional calendar/time standard.

Configuration must be restricted to an explicit AI-01 permission, scoped to the organization, validated (non-negative start delay and a defined finite or explicitly unlimited window), versioned and audited with actor, timestamp, old/new values and effective time. Ordinary service operators must not be able to change entitlement policy. Each eligibility decision records the policy/configuration version used. Changes apply from their approved effective time; historical decisions are not rewritten. The system must clearly handle existing lapsed members when a new configuration becomes effective and re-evaluate access at the next protected action.

If the configured limited-access window ends, the member loses access to services classified `LIMITED_FORMER_MEMBER`, but retains public access and account/renewal support unless an approved policy explicitly changes those classifications. No grace duration is hard-coded.

**Safe default:** if a service has no approved access classification, deny the restricted action with a review-required outcome; do not silently treat it as public or current-member-only. Existing requests should remain visible to their requester according to privacy policy even if membership later expires, while new requests and fulfilment actions are re-evaluated under the service's approved rule. Renewal/account-support routes must remain discoverable to members with lapsed membership.

The exact service catalogue, permitted former-member services, alumni/lecturer eligibility, default lapse-age values and any service-specific limits require Project Owner approval. The configurability of the lapse threshold, window duration and per-service access classification is approved by the Project Owner. Staff case handling remains separately permission-controlled.


#### Isolated implementation added (not yet integrated)

The backend draft branch now includes `src/members/member-service-access.ts` and its unit tests. The pure `evaluateMemberServiceAccess` function accepts the service classification, authoritative member/period snapshot, evaluation instant and effective organization configuration. It implements the five classifications above without database, notification, Finance or authorization side effects.

For `LIMITED_FORMER_MEMBER`, the helper:
- requires an activated member with an active linked account and rejects pending, suspended or archived records;
- uses the latest prior ACTIVE/EXPIRED period end as the lapse anchor;
- applies the configured delay, then the configured finite window (or an explicitly configured unlimited window);
- requires the service code to be explicitly listed and applies category restrictions only when configured;
- uses a half-open access window: access begins at the calculated start instant and ends exclusively at the calculated end instant;
- returns the effective configuration version and the period-end anchor used for the decision.

For `CURRENT_MEMBER`, it delegates to the shared active-membership evaluator. PUBLIC and ACCOUNT_SUPPORT do not require a membership record in this entitlement helper. STAFF_ONLY returns a permission-required denial because staff authorization remains AI-01-owned.

This is an isolated, tested policy primitive only. There is no service catalogue persistence, organization configuration UI/API, database model, Member Services request workflow or controller integration yet. Callers must still enforce authentication, ownership and AI-01 permissions. No default lapse duration or service list has been selected.


**Additional fail-closed checks added:** former-member access now requires the member record to be explicitly `INACTIVE`; an `ACTIVE` member with no current active period is not silently reclassified as lapsed. Any future-dated membership period (including a pending renewal/activation period) blocks former-member access until resolved. Overlapping historical periods also return a source-data-inconsistent decision rather than selecting one arbitrarily. These safeguards are covered by unit tests.

### 6.6 Secretariat

Secretariat staff access is controlled by AI-01 permissions and assigned responsibility. A member's eligibility status may affect the member-facing action (for example, requesting a member-only certificate) but must not grant staff access to correspondence, meeting records or case files.

## 7. Compliance dimensions must remain separate

The existing `goodStandingStatus`, `financialStatus` and `disciplinaryStatus` fields must not be collapsed into the active-membership predicate.

- Financial settlement is owned by AI-03. A cached compliance label is not authoritative proof of a specific charge settlement.
- Good-standing restrictions may affect elections or candidacy only if the constitution/policy defines the rule, evidence source, effective dates, decision authority and appeal process.
- Disciplinary status must not become a blanket access denial without an approved rule. Sensitive case details must never leak through generic reason codes.

For example, a future policy could define a candidate-only restriction for a specific confirmed sanction. That must be a distinct policy rule, not an undocumented side effect of `disciplinaryStatus != CLEAR`.

## 8. Student duration and alumni verification

Approved membership facts:
- Student membership is limited to a maximum of four years.
- Alumni membership is available only after graduation is confirmed.

Current data gaps:
- `yearOfStudy` is not a reliable substitute for a verified admission/cohort date and may be edited or stale.
- `graduationYear` is a year value, not proof that graduation was confirmed.

Before enforcement, the Project Owner must approve the source of truth and correction process for admission date/cohort, interruptions/deferments/extensions (if any), and graduation verification. The model should preserve verification status, verifier, timestamp and evidence reference without exposing uploaded documents in ordinary eligibility responses.

Until those facts are available, records with ambiguous duration or unconfirmed graduation should return an explicit `STUDENT_DURATION_UNVERIFIED` or `ALUMNI_GRADUATION_UNCONFIRMED` review outcome for the affected workflow; do not invent a start date or infer graduation.

## 9. Evaluation checkpoints and revalidation

Evaluate at the point of action, not only when a screen first loads:

| Workflow | Required evaluation point |
|---|---|
| Registration completion | Before membership activation |
| Membership renewal | Before period activation |
| Election application | At submission |
| Candidate approval | Before candidate is admitted to ballot |
| Voter roll | At approved snapshot cutoff |
| Ballot access | Against frozen voter roll at ballot authorization |
| Election certification | Revalidate required election/candidate conditions under approved rules |
| Position appointment | Before assignment becomes active |
| Position assignment activation | Again at activation, not just creation |
| Member-only service request | At request submission |
| Restricted certificate/document issuance | At issuance |

Where a workflow uses a snapshot, persist the policy version, evaluated time, source record versions/identifiers, decision reference and reason codes. Do not recompute a historical decision silently under a newer policy version.

For long-running actions, use revalidation immediately before the irreversible/privileged transition. Handle concurrent status/period changes transactionally or through an agreed consistency strategy; a stale UI decision is never sufficient authority.

## 10. Reason-code catalogue (initial proposal)

| Code | Meaning |
|---|---|
| `MEMBER_NOT_FOUND` | Member does not exist in the organization scope |
| `MEMBER_NOT_ACTIVE` | Member status is not active |
| `ACTIVATION_INCOMPLETE` | Required account/member activation is incomplete |
| `USER_ACCOUNT_NOT_ACTIVE` | Linked account is not active for an authenticated action |
| `NO_ACTIVE_MEMBERSHIP_PERIOD` | No active period covers evaluation time |
| `MEMBERSHIP_PERIOD_PENDING` | Applicable period has not been activated |
| `MEMBERSHIP_PERIOD_EXPIRED` | Applicable membership period has expired |
| `MEMBERSHIP_PERIOD_CONFLICT` | Conflicting/overlapping periods require review |
| `CATEGORY_NOT_ELIGIBLE` | Category is not permitted for this purpose |
| `POSITION_SELECTION_METHOD_UNDEFINED` | Position is not classified as elective or appointed |
| `STUDENT_DURATION_UNVERIFIED` | Four-year entitlement cannot be established from verified facts |
| `ALUMNI_GRADUATION_UNCONFIRMED` | Graduation confirmation is absent |
| `POLICY_REVIEW_REQUIRED` | A required policy decision is not approved/configured |
| `SOURCE_DATA_INCONSISTENT` | Required source facts conflict or are incomplete |

Reason codes should reveal only what the caller is permitted to know. For public or low-trust callers, return a safe generic message and a correlation reference.

## 11. Audit and privacy

Record a decision audit for consequential actions (activation, candidate admission/rejection, voter-roll inclusion/exclusion, appointment activation, restricted service issuance). Capture:
- organization, member and purpose;
- evaluated time and policy version;
- eligible/denied outcome and stable reason codes;
- decision/correlation reference;
- actor or system process;
- relevant source record identifiers/versions;
- downstream action reference, where applicable.

Use the shared AI-01 audit mechanism and conventions once confirmed. Avoid copying national IDs, identity-document contents, sensitive disciplinary narratives, full financial records or unnecessary personal data into audit metadata.

Eligibility evaluation must not mutate member state. State transitions belong to the relevant application workflow and must be separately authorized and audited.

## 12. Time, calendar and membership-period rules

Use a single injected clock for deterministic tests. Organization timezone should be explicit; the current KUHRSA operational assumption is `Africa/Nairobi`, subject to confirmation as an organization setting.

Membership cycle is September through August (often described informally as September-to-September). The exact inclusive/exclusive dates and renewal cutoff must be represented as explicit instants under the approved timezone policy. Do not construct dates using server-local timezone defaults.

No scheduled expiry/renewal behavior should be added until the period service, timezone, idempotency and operational ownership are agreed.

## 13. Test strategy

The implementation test matrix must include:

- Each member category against each purpose.
- Every member status and activation status.
- Linked user absent, active, inactive, suspended and locked.
- No period; pending; active; expired; cancelled; starts exactly at evaluation time; ends exactly at evaluation time.
- Multiple/overlapping active periods and concurrent period changes.
- Student year 1–4, missing/stale year, verified admission/cohort date and the approved four-year boundary.
- Alumni with and without verified graduation; lecturer records.
- Election voter-roll snapshot, candidate application, candidate revalidation, post-snapshot status change and ballot replay.
- Elective versus appointed position; undefined selection method must fail closed.
- Good-standing, financial and disciplinary dimensions independently varied to prove they do not silently block general membership.
- Member Services inactive/active tiers and staff permission separation.
- Tenant isolation, unauthorized caller, safe reason-code disclosure and audit completeness.
- Policy-version changes and deterministic historical decision reproduction.
- Idempotency, transaction races and stale-decision rejection.

## 14. Dependencies and approval gates

Before implementation:
1. Project Owner confirms the position-by-position elective/appointed classification and appointed-role eligibility.
2. Project Owner confirms voter-roll cutoff and post-snapshot change policy.
3. Project Owner confirms student four-year entitlement evidence, exceptions and alumni graduation-verification authority.
4. Project Owner confirms standing/disciplinary restrictions, if any, and appeal process.
5. Project Owner confirms inactive-member access and Member Services catalogue.
6. AI-01 confirms shared authorization, audit, clock/timezone, internal-service and event conventions.
7. AI-03 and AI-01 complete the Finance activation/settlement integration contract; eligibility must not bypass it.

Until these gates are met, this document is a design proposal only. No new enum, table, endpoint, permission, migration, automated restriction or election enforcement is authorized by this document.

## 15. Recommended implementation sequence after approval

1. Freeze the domain policy matrix and version it.
2. Agree shared DTOs, error semantics and module boundary with AI-01.
3. Implement a pure eligibility policy evaluator with an injected clock and no side effects.
4. Add a repository/query layer that loads organization-scoped facts consistently.
5. Add purpose-specific wrappers for membership, voting, candidacy, appointments and member services.
6. Integrate evaluation at each action checkpoint; do not rely on frontend-only checks.
7. Add audit and safe response mapping through shared AI-01 conventions.
8. Add unit, integration, concurrency and authorization tests.
9. Review with AI-01/AI-03 and Project Owner before merge or deployment.

---
**AI-02 conclusion:** Establish one shared, purpose-aware membership eligibility decision service, but keep membership validity, financial settlement, constitutional standing, authentication and authorization as separate authorities. This avoids both bypasses and accidental over-restriction.


## 16. Isolated evaluator implementation status (2026-12-04)

The branch now contains a side-effect-free policy evaluator at
`src/members/membership-eligibility.ts` and focused unit tests at
`src/members/membership-eligibility.spec.ts`.

The helper:
- Consumes an explicit member/source snapshot, organization scope, purpose and evaluation instant; it does not query Prisma or external services.
- Enforces active member status, completed activation (or an explicitly approved legacy exemption), an active half-open membership period, and optional active-user requirement.
- Fails closed on missing, malformed, cross-organization or overlapping-period facts.
- Applies student-only voting/elective-candidacy rules and requires an authoritative verified student four-year entitlement result; an unverified or exhausted entitlement cannot pass.
- Requires confirmed graduation for Alumni records.
- Requires an explicitly classified ELECTIVE position for elective candidacy. APPOINTED positions are not treated as elective.
- Returns a policy version and stable reason codes; it does not expose evidence or sensitive case details.
- Does not use financial compliance, good-standing or disciplinary labels as implicit blanket gates.
- Returns POLICY_REVIEW_REQUIRED for appointment eligibility because the Project Owner has not yet approved the appointed-role category/authority/qualification matrix.

This is deliberately not wired into GovernanceService, Elections, registration, Member Services or any API. It does not add a schema field, migration, permission, audit implementation or endpoint. The authoritative student-entitlement/graduation facts, approved selection-method field, shared audit/clock conventions and transactional revalidation contracts must be supplied before domain integration. The evaluator's inputs are explicit policy facts, not claims that the current database already stores them.

The unit tests cover period boundaries, activation and account states, student/alumni rules, selection method, missing member, tenant mismatch, overlapping periods and invalid evaluation timestamps. CI is required before treating this implementation as validated.
