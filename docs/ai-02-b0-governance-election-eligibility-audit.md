# AI-02 B0 Governance and Election Eligibility Enforcement Audit

Date: 2026-12-04
Branch: `ai-02/b0-membership-lifecycle-foundation`

## Scope and limits

Read-only source audit of the backend governance position/assignment model and service. Checked the backend source root for a dedicated elections module; no `src/elections` module or election controller/service was present in the inspected branch tree. This is a source-tree finding, not a claim that no election UI or external workflow exists in another repository.

No code, schema, election, member or production records were changed.

## Confirmed governance model

### Position model

The Prisma `Position` model has:

- name, code, description;
- ACTIVE/other position status;
- `isExecutive` boolean.

There is no position selection-method attribute distinguishing elective from non-elective/appointed roles. The create/update position DTOs expose `isExecutive` but no election method. Therefore the backend cannot currently represent the Project Owner's rule that vice positions are non-elective while other positions may be elective, independently of whether a role is executive.

### Assignment creation

`GovernanceService.createPositionAssignment()`:

- verifies that the member exists in the organization;
- verifies that the position and term exist;
- checks position active status, term status and assignment date bounds;
- prevents overlapping assignments to the same position/term;
- prevents one member from holding overlapping executive assignments;
- creates a PENDING assignment and audit record.

The member lookup selects member ID/number and linked user's name only. It does not select or validate:

- Member category (STUDENT / ALUMNI / LECTURER);
- Member status (ACTIVE / PENDING / SUSPENDED etc.);
- activation status;
- active MembershipPeriod;
- constitutional/election eligibility or good-standing state.

Consequently, based on the inspected method, the assignment API does not itself enforce the approved rule that only active Students can hold elective executive positions. It also does not establish whether the assignment is an election result or a non-elective appointment.

### Assignment activation

The inspected activation method checks pending assignment state, active position, active term and assignment dates. It does not re-evaluate the member's category, membership status or active period. This means eligibility could also become stale between assignment creation and activation unless another shared guard exists outside the inspected service; no such guard was identified in this audit.

### Election functionality

No dedicated elections module/controller/service was found under the backend `src` tree on this branch. The inspected backend governance service provides manual position assignment, not candidate applications, nomination deadlines, voter eligibility, ballots, vote counting or certified election results.

This does not prove that no election frontend exists in the separate portal repository. It means this backend branch does not currently expose an election domain implementation in the inspected source tree.

## Approved policy to preserve

- Only Students are eligible to vote and hold elective executive positions.
- Vice positions are explicitly non-elective; they are appointed/assigned, not elected.
- Alumni and Lecturers are not eligible to vote or contest elective executive positions.
- Membership/account status must not be inferred from one another. An active login alone is not proof of active membership.
- Election eligibility must be evaluated against authoritative membership status and active membership period at the required decision points.
- Governance assignment authority and privileged system administration remain separate.

## Gaps and design recommendations

1. **Position selection method:** introduce a controlled, auditable distinction such as ELECTIVE versus APPOINTED only after Project Owner approves the full classification of every configured role. Do not infer the method from names containing "Vice" or hardcode a list of position codes.
2. **Eligibility policy:** centralize a reusable eligibility evaluator for candidate application, voter authorization and final assignment/activation. For elective executive roles, require Student category and valid active membership/period, then apply any separately approved standing/disciplinary requirements.
3. **Voter eligibility:** evaluate at the election's defined eligibility snapshot/cut-off and again at ballot authorization as appropriate; freeze an auditable voter roll to prevent arbitrary changes during voting.
4. **Candidate eligibility:** validate at application and before final certification/assignment. Preserve application and disqualification reasons in audit history.
5. **Appointment pathway:** non-elective vice positions must use an appointment workflow with the appropriate authority and audit trail, not a ballot. Exact appointing authority and approval sequence require owner/governance confirmation.
6. **Assignment lifecycle:** revalidate eligibility when a pending assignment is activated; define what happens if a member's period expires or status changes during an existing term.
7. **Election backend scope:** coordinate with AI-01/AI-03 and portal owners before defining election APIs, identity/role permissions, immutable ballot handling, audit, secrecy, and result certification.
8. **Data migration:** existing positions have no selection method. Classify them only through an owner-approved mapping; do not infer and bulk-update existing position records.

## Recommended implementation sequence

- Project Owner approves the elective/appointed classification of each governance role, including every vice role and the appointing authority.
- AI-01 reviews shared identity, permission and audit primitives.
- AI-02 designs a shared membership eligibility contract with AI-02 membership lifecycle and the election/appointment workflows.
- Add backend tests for category, member status, period validity, eligibility changes between application and certification, vice appointment, and stale assignment activation.
- Implement schema/API changes only after the policy and shared contracts are reviewed and approved.

## Validation statement

This is a source-level audit only. No runtime, database, deployment or election-process test was performed. No claim is made that the latest documentation commit has passed CI unless a workflow run is independently visible.
