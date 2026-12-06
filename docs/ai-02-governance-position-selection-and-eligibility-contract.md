# AI-02 Governance Position Selection and Eligibility Contract

**Work package:** WP-4  
**Status:** Design proposal for Project Owner approval; no schema/API behavior changed  
**Owner:** KUHRSA-AI-02 — Governance & Leadership

## 1. Purpose

The current backend models whether a position is executive through `Position.isExecutive`, but it does not model how a person obtains the position. That is insufficient for elections and appointments: an executive flag is not evidence that a position is elected.

This document defines the proposed selection-method contract and the approval gaps that must be resolved before implementation.

## 2. Existing source findings

The current `Position` model has `name`, `code`, `description`, `status` and `isExecutive`; it has no elective/appointed classification.

The current position create/update DTOs likewise expose only `isExecutive`. Position assignment creation checks member existence, position/term status, date range and assignment conflicts, but does not enforce member category, membership activation, current membership period, or an election/appointment route. Assignment activation checks position/term/date status but does not revalidate member eligibility.

The seed currently defines these positions:

| Position code | Position |
|---|---|
| `CHAIRPERSON` | Chairperson |
| `VICE_CHAIRPERSON` | Vice Chairperson |
| `SECRETARY_GENERAL` | Secretary General |
| `DEPUTY_SECRETARY_GENERAL` | Deputy Secretary General |
| `TREASURER` | Treasurer |
| `DEPUTY_TREASURER` | Deputy Treasurer |
| `PUBLICITY_SECRETARY` | Publicity Secretary |
| `DEPUTY_PUBLICITY_SECRETARY` | Deputy Publicity Secretary |
| `ORGANIZING_SECRETARY` | Organizing Secretary |
| `DEPUTY_ORGANIZING_SECRETARY` | Deputy Organizing Secretary |
| `LEGAL_AFFAIRS_OFFICER` | Legal Affairs Officer |
| `LEGAL_REPRESENTATIVE_YEAR_1` | Legal Representative – Year 1 |
| `LEGAL_REPRESENTATIVE_YEAR_2` | Legal Representative – Year 2 |
| `LEGAL_REPRESENTATIVE_YEAR_3` | Legal Representative – Year 3 |
| `LEGAL_REPRESENTATIVE_YEAR_4` | Legal Representative – Year 4 |
| `ICT_MANAGER` | ICT Manager |

## 3. Confirmed policy constraints

1. Only Students are eligible to vote.
2. Only Students are eligible to hold elective executive positions.
3. Vice positions are non-elective and are appointed, not elected.
4. Student eligibility is subject to the approved maximum four-year period and must be verified from authoritative records.
5. Alumni membership requires graduation to be confirmed.
6. Appointment eligibility is not yet fully specified. The fact that a position is appointed does not automatically make every member category eligible.
7. Position selection method must be explicit, never inferred from its name, description or `isExecutive` flag.

## 4. Preliminary classification register — approval required

The Project Owner has confirmed that vice positions are appointed. The following classification is therefore recorded as confirmed at the selection-method level:

| Position code | Proposed selection method | Status |
|---|---|---|
| `VICE_CHAIRPERSON` | `APPOINTED` | Confirmed by Project Owner's vice-position clarification |
| `DEPUTY_SECRETARY_GENERAL` | `APPOINTED` | Proposed as a deputy/vice position; confirm if included in the clarification |
| `DEPUTY_TREASURER` | `APPOINTED` | Proposed as a deputy/vice position; confirm if included in the clarification |
| `DEPUTY_PUBLICITY_SECRETARY` | `APPOINTED` | Proposed as a deputy/vice position; confirm if included in the clarification |
| `DEPUTY_ORGANIZING_SECRETARY` | `APPOINTED` | Proposed as a deputy/vice position; confirm if included in the clarification |

The following positions remain **unclassified pending explicit approval**. They are not automatically designated elective merely because they are not named as vice/deputy positions:

- Chairperson
- Secretary General
- Treasurer
- Publicity Secretary
- Organizing Secretary
- Legal Affairs Officer
- Legal Representatives for Years 1–4
- ICT Manager

The Project Owner should confirm the selection method for each. If the intended policy is that all non-vice positions in this list are elective, that should be explicitly approved.

## 5. Proposed data contract

Introduce a required position-selection classification, conceptually:

- `ELECTIVE`
- `APPOINTED`
- `UNCLASSIFIED` (temporary safe state for existing/unreviewed records only)

Do not use `isExecutive` as a substitute. A position may be executive or non-executive independently of its selection method.

Proposed behavior:

- New position creation must provide an approved selection method.
- Existing positions remain `UNCLASSIFIED` until reviewed; they must not enter election nomination/ballot workflows while unclassified.
- An unclassified position cannot be used to create an active governance assignment until its classification is approved.
- Changing selection method after an assignment or election exists must be blocked or handled through a dedicated audited governance change workflow; historical election and appointment records retain their original method.
- Election candidate and ballot workflows may target only `ELECTIVE` positions.
- Appointment workflows may target only `APPOINTED` positions and must record the appointing authority and approval evidence according to the approved governance policy.
- Selection method changes, classification approval and migration of seeded positions must be auditable.

The final Prisma enum/field name and migration strategy will be aligned with AI-01's schema conventions before code is written.

## 6. Eligibility enforcement points

The same membership eligibility policy must be evaluated at each consequential boundary:

1. **Election setup:** only approved `ELECTIVE` positions may be configured for election.
2. **Candidate application:** member must be a Student, have a valid active membership period and completed activation, meet verified four-year student entitlement, and satisfy any separately approved election rules.
3. **Voter-roll snapshot:** only eligible Students at the approved cutoff instant are included. The Project Owner must define the cutoff and whether/how later status changes affect an already frozen roll.
4. **Vote casting:** verify voter identity and eligibility against the election's authoritative snapshot and anti-duplicate-vote controls; do not trust browser-provided member IDs or eligibility.
5. **Appointment proposal:** only approved `APPOINTED` positions; eligibility must use a separately approved member-category and qualification matrix.
6. **Assignment activation:** revalidate member eligibility and selection-method route immediately before activation, inside the transaction or through an approved concurrency-safe protocol. A stale eligibility result from assignment creation is insufficient.

The current evaluator is a pure helper and accepts an explicit authoritative snapshot. It is not yet connected to database queries or governance routes.

## 7. Appointment and election authority

The following are not inferred:

- Who may nominate, recommend, approve or appoint a person to each appointed position.
- Whether an appointment requires Chairperson, Executive Committee, Patron, Super Admin, or another authority.
- Which member categories may hold appointed roles.
- Whether appointments require a vote/ratification or fixed term.
- Whether legal representatives or ICT Manager are elective, appointed, or specialist appointments.
- Candidate eligibility beyond the confirmed Student-only rule and verified four-year entitlement.
- Voter-roll cutoff, voter eligibility snapshot locking, appeals and election disputes.

These require Project Owner approval and, where relevant, constitutional/legal review.

## 8. Implementation sequence after approval

1. Freeze the complete position-to-selection-method matrix and appointment authority/category rules.
2. Confirm shared audit and trusted time conventions with AI-01.
3. Add a schema classification field and safe migration for existing seeded/custom positions; no implicit elective default.
4. Update position DTOs and service validation so unclassified positions cannot enter consequential workflows.
5. Add candidate/appointment route guards using the shared eligibility evaluator and authoritative facts.
6. Revalidate eligibility at assignment activation and preserve the decision/policy version in the audit record.
7. Add integration tests for cross-organization records, inactive members, pending/expired periods, Alumni/Lecturer restrictions, unclassified positions, and stale eligibility between creation and activation.
8. Integrate Elections only after its authoritative election, ballot, voter snapshot and audit contracts are available.

## 9. Project Owner decisions requested

Please approve or correct the following:

- **PO-GOV-01:** Confirm whether all five vice/deputy positions listed above are appointed, or identify the exceptions.
- **PO-GOV-02:** Classify each remaining position listed in Section 4 as `ELECTIVE` or `APPOINTED`.
- **PO-GOV-03:** Define which member categories may hold appointed positions and any qualifications/experience requirements.
- **PO-GOV-04:** Identify the appointing/approving authority for each appointed position and whether ratification is required.
- **PO-GOV-05:** Define voter-roll cutoff and the treatment of suspensions, expiry, graduation or other eligibility changes after the roll is frozen.
- **PO-GOV-06:** Confirm any additional candidate restrictions or disqualifications. Do not assume financial arrears, disciplinary status or generic good-standing labels are automatic disqualifiers without explicit policy.

No schema migration, runtime enforcement, seed reclassification, production data change, merge or deployment is authorized by this proposal.
