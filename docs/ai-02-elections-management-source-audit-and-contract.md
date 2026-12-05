# AI-02 Elections Management — Source Audit and Implementation Contract

**Status:** Design/source audit only; no election runtime, database migration, or policy defaults introduced.

## 1. Source audit

Searches of the backend default branch found no Elections module/service/controller or persisted Election, Candidate, Ballot or Vote models. Searches of the portal default branch found no election management workspace or voting UI. Elections Management is therefore not yet implemented in the inspected default-branch source. This does not rule out unmerged work on other branches.

Existing related capabilities include member identity/category/period records, the AI-02 pure membership eligibility evaluator, governance positions/terms/assignments, organization-scoped authentication and AuditLog.

The existing Position model has no explicit selection-method classification. The isExecutive flag is not evidence that a position is elective.

## 2. Ownership boundaries

- AI-02: election configuration, candidate applications, voter eligibility, voter-roll snapshots, ballot/vote workflow, results records and governance assignment hand-off.
- AI-01: authentication/session, trusted time, organization/permission enforcement, audit conventions, event infrastructure and shared cryptographic primitives.
- AI-03: notification delivery and document/file storage integrations.
- Project Owner: constitutional/policy decisions, election authority, eligibility cutoff, disputes/appeals, result ratification and publication authority.

## 3. Confirmed eligibility constraints

1. Only Students may vote.
2. Only Students may contest elective executive positions.
3. Student eligibility is subject to the four-year maximum and requires verified authoritative entitlement.
4. Alumni membership requires confirmed graduation. Alumni are not eligible to vote or contest elective executive positions under the currently stated Student-only rule.
5. Lecturers are not eligible to vote or contest elective executive positions under the currently stated Student-only rule.
6. Vice positions are appointed, not elected. All Deputy positions are proposed as appointed, but the Project Owner must confirm whether the vice-position clarification includes each Deputy role.
7. Unclassified positions must never be offered as election positions.
8. Do not silently use financial arrears, generic good-standing or disciplinary labels as election disqualifiers without explicit approval.

The membership evaluator is a policy primitive, not an election authorization layer. Election decisions must be evaluated server-side against authoritative records and persisted decision evidence.

## 4. Proposed domain model (not schema-frozen)

- Election: organization, name/reference, lifecycle status, opening/closing instants, creator and approved configuration version.
- ElectionPosition: election-to-position relationship; only explicitly classified ELECTIVE positions may be attached.
- CandidateApplication: election, position, member, submitted timestamp, status, required evidence references and eligibility decision/version.
- VoterRollSnapshot: election, cutoff instant, frozen timestamp, policy version, snapshot hash/version, count and status.
- EligibleVoter: snapshot-to-member relation; client-supplied eligibility is never trusted.
- Ballot: election, eligible voter, issuance/consumption state and unique token hash or equivalent approved anti-replay reference.
- Vote: election, position, candidate choice (or abstention if approved), cast timestamp and immutable ballot reference. Identity-to-choice separation must be considered if secret ballot is required.
- ElectionActivity: append-only lifecycle and administrative activity.
- ElectionResult: tally outputs, validation status, ratification status and evidence reference.

Final fields, privacy model and schema must align with AI-01 conventions and Project Owner decisions.

## 5. Candidate lifecycle labels (discussion only)

Potential statuses: DRAFT, APPLICATIONS_OPEN, APPLICATIONS_CLOSED, VOTER_ROLL_REVIEW, VOTER_ROLL_FROZEN, VOTING_OPEN, VOTING_CLOSED, TALLY_PENDING_REVIEW, RESULTS_PENDING_RATIFICATION, RATIFIED, CANCELLED, DISPUTED.

These are design labels, not implemented statuses or approved institutional policy. Result publication, ratification and dispute workflows must not be inferred from a successful tally.

## 6. Security and integrity requirements

- Resolve organization, actor and member identity from the authenticated server-side principal; never trust browser-supplied IDs as authorization.
- Enforce election-specific permissions and organization scope on every read and mutation.
- Prevent APPOINTED or UNCLASSIFIED positions from being used as election positions.
- Re-evaluate candidate eligibility at submission and at the approved final review boundary.
- Freeze voter roll at an approved cutoff; persist cutoff instant, policy/configuration version and snapshot provenance.
- Prevent duplicate voting with database-enforced uniqueness at the appropriate election/position/voter scope.
- Consume ballot and record vote exactly once through a transaction or concurrency-safe idempotent operation.
- If secret ballot is required, do not expose vote choice to ordinary election administrators. Separate voter eligibility/ballot issuance from vote-choice storage, with access controls and audit that does not reveal choices.
- Ballot tokens must be high entropy, single use, stored hashed and never logged.
- Submitted votes are immutable. Corrections, spoiled ballots, recounts and reruns require explicit policy.
- Audit configuration, candidate review, voter-roll changes, ballot issuance/consumption, tally, ratification and disputes without recording secret vote choices in general audit logs.
- No email/SMS delivery or result publication until AI-03 notification integration and Project Owner authority are approved.
- Use AI-01 trusted time and UTC timestamp conventions; institutional timezone is used for calendar interpretation.

## 7. Required Project Owner decisions

- PO-ELEC-01: who may create, approve, open, suspend, cancel and close an election?
- PO-ELEC-02: confirm which of the existing 16 positions are ELECTIVE versus APPOINTED. Confirm each Deputy position explicitly.
- PO-ELEC-03: minimum/maximum membership duration, year-of-study restrictions, academic standing or other candidate evidence requirements and disqualifications.
- PO-ELEC-04: application reviewers, required evidence, appeal path and deadlines.
- PO-ELEC-05: exact voter eligibility snapshot cutoff and treatment of suspension, expiry, graduation, category change or data correction after freeze.
- PO-ELEC-06: secret versus open ballot, one vote per position, abstention, ranking, multiple seats, tie-breaking and ballot invalidation.
- PO-ELEC-07: minimum application/voting duration, timezone interpretation, extensions and emergency pause/resume rules.
- PO-ELEC-08: tally verification, observers, recount, ratification authority, publication authority and finality.
- PO-ELEC-09: challenge window, evidence, adjudicating authority, remedies and effect on terms/assignments.
- PO-ELEC-10: retention/privacy for voter-roll snapshots, identity-to-ballot records, vote data, audit evidence and post-election access.
- PO-ELEC-11: appointing authority and member-category/qualification matrix for APPOINTED positions.

## 8. Implementation sequence after decisions

1. Freeze position-selection and election-authority matrix.
2. Agree shared auth, permission, time, audit and event conventions with AI-01.
3. Implement additive schema and organization-scoped unique constraints.
4. Implement election configuration and controlled lifecycle transitions.
5. Implement candidate applications and eligibility decision evidence.
6. Implement voter-roll preview, approval and immutable snapshot.
7. Implement secure ballot issuance and exactly-once vote casting.
8. Implement tally validation, ratification and disputes only to approved rules.
9. Integrate portal, notifications and storage through AI-03 contracts.
10. Add adversarial tests for cross-org access, duplicate ballots, stale eligibility, replay, concurrent voting, cancellation and secret-ballot confidentiality.

No runtime election behavior is enabled by this document.
