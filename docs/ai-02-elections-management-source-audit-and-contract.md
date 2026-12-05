# AI-02 Elections Management — Source Audit and Constitution-Driven Contract

**Status:** Design/source audit only; no election runtime, database migration, or policy defaults introduced.

## 1. Source audit

Searches of the backend default branch found no Elections module/service/controller or persisted Election, Candidate, Ballot or Vote models. Searches of the portal default branch found no election management workspace or voting UI. Elections Management is therefore not yet implemented in the inspected default-branch source. This does not rule out unmerged work on other branches.

Existing related capabilities include member identity/category/period records, the AI-02 pure membership eligibility evaluator, governance positions/terms/assignments, organization-scoped authentication and AuditLog.

The existing Position model has no explicit selection-method classification. The `isExecutive` flag is not evidence that a position is elective.

## 2. Source hierarchy and ownership

- The Revised KUHRSA Constitution, 2026 is the primary source for constitutional offices, election structure, IEC constitution and powers, ballot principles, petitions and assumption of office.
- Explicit Project Owner clarifications supplement the Constitution where given, including adding Organizing Secretary to the elective list and confirming that Vice Chairperson is the only vice office.
- Approved membership policy supplies membership-category eligibility rules, subject to any constitutional conflict being referred for owner/constitutional resolution.
- AI-02: election configuration, candidate applications, voter eligibility, voter-roll snapshots, ballot/vote workflow, results records and governance assignment hand-off.
- AI-01: authentication/session, trusted time, organization/permission enforcement, audit conventions, event infrastructure and shared cryptographic primitives.
- AI-03: notification delivery and document/file storage integrations.
- Project Owner / constitutional organs: policy decisions and any approvals reserved to them by the Constitution.

## 3. Approved elective office register

Article IX section 9.3 lists the elective offices. The Project Owner has additionally directed that Organizing Secretary be included. The Chairperson and Vice Chairperson are elected together as a joint ticket under Articles VIII 8.5 and IX 9.9.

1. Chairperson
2. Vice Chairperson — joint ticket with Chairperson
3. Secretary General
4. Treasurer / Finance Director
5. Publicity Secretary / Public Relations Officer
6. Legal Affairs Secretary
7. Academic and Research Director
8. Membership and Welfare Director
9. Sports, Culture and Talent Director
10. Organizing Secretary — included by explicit Project Owner clarification

There is only one vice office: Vice Chairperson. No Deputy Secretary General, Deputy Treasurer, Deputy Publicity Secretary, Deputy Organizing Secretary, or other deputy/vice office exists in the approved KUHRSA executive structure. Such positions must not be seeded, displayed, assigned, offered as election vacancies or created as implied counterparts.

Existing seed names/codes that differ from constitutional office titles require a controlled mapping decision before migration or renaming. Do not create duplicate offices merely to preserve alternate labels.

## 4. Non-elective and additional offices

ICT Manager is present in the existing seed register but is not listed among Article IX 9.3 elective offices. It must not be offered as an election vacancy unless the Constitution is amended or an authorized additional-office decision expressly establishes an electoral route.

No deputy positions are recognized. Article VII 7.2(j) permits additional offices to be established by the General Assembly; any such office must have an explicit approval record, title, selection method, appointing/electing authority, eligibility rules and effective term before it is configured. The system must not invent these details.

## 5. Independent Electoral Commission (IEC)

Article X establishes the Independent Electoral Commission as an independent constitutional organ, not a permanent Executive Board committee.

The system must support:
- Exactly seven Commissioners for each electoral cycle.
- Executive Board invitation of applications/nominations.
- General Assembly approval of Commissioners before they assume office.
- Commissioners electing their own Chairperson, Vice Chairperson and Secretary from among themselves.
- A separate, time-bounded IEC instance linked to its electoral cycle.
- Independent administration of nominations, candidate vetting/registration, electoral timelines, campaign supervision, voting, tallying, results, petitions and electoral regulations, within the Constitution.
- Commissioner impartiality, conflict-of-interest disclosure and recusal.
- Commission closure only after final results, petitions/disputes and its final report to the General Assembly are completed.

The IEC's internal Vice Chairperson is an officer of the Commission; it does not create a second Vice Chairperson office in the elected Executive Board. IEC permissions must be scoped to the approved commission and electoral cycle and cease on constitutional closure.

## 6. Constitution-driven election workflow and safeguards

- Elections are held during the period approved by the University (Article IX 9.4).
- Candidate nomination and vetting are administered by the IEC.
- Chairperson and Vice Chairperson nominations/election must be represented as one joint ticket, not independent contests (Articles VIII 8.5 and IX 9.9).
- Voting is by secret ballot. Physical, electronic or another lawful method may be used subject to IEC and University approval (Article IX 9.13).
- Each eligible member has one vote per elective office or ticket (Article IX 9.13).
- Election petitions are filed within 48 hours after results declaration and determined within seven days (Article IX 9.18).
- Assumption of office follows final results, expiry/resolution of petitions and the prescribed oath (Article IX 9.20).
- The system must distinguish tally completion from final results, petition resolution, oath and assumption of office. It must not automatically publish or activate elected assignments merely because votes have been tallied.
- The IEC's final report and closure are part of the constitutional lifecycle (Article X).

## 7. Membership eligibility and constitutional discrepancy

The currently approved membership policy states that only Students may vote and contest elective executive positions; Students are subject to the four-year maximum and verified entitlement. Alumni membership requires confirmed graduation. Lecturers and Alumni are not eligible to vote or contest under the currently approved Student-only rule.

The Constitution's Article IX 9.2 wording refers to duly registered Ordinary Members for voting, while candidate qualifications also refer to registered students. If the constitutional definition of Ordinary Member could include categories beyond Students, that is a policy/constitutional discrepancy requiring explicit Project Owner or competent constitutional interpretation. Do not silently broaden or narrow the approved voter pool in code.

Eligibility must be evaluated server-side against authoritative records and the policy version applicable to the election. Do not silently use financial arrears, generic good-standing or disciplinary labels as election disqualifiers without explicit approval.

## 8. Proposed domain model (not schema-frozen)

- Election: organization, reference, name, approved electoral period, lifecycle status, creator and approved configuration version.
- ElectionPosition: election-to-position relationship; only explicitly classified ELECTIVE positions may be attached.
- JointTicket: links Chairperson and Vice Chairperson candidate applications as one contesting ticket.
- CandidateApplication: election, position/ticket, member, submitted timestamp, status, evidence references and eligibility decision/version.
- ElectoralCommission: electoral cycle, seven-member roster, approval record, internally selected officers, start/end and closure evidence.
- VoterRollSnapshot: election, cutoff instant, frozen timestamp, policy version, snapshot hash/version, count and approval status.
- EligibleVoter: snapshot-to-member relation; client-supplied eligibility is never trusted.
- Ballot: election, eligible voter, issuance/consumption state and unique token hash or equivalent approved anti-replay reference.
- Vote: election, contest/position, candidate choice, cast timestamp and immutable ballot reference. Identity-to-choice separation is required to protect secret ballot.
- ElectionActivity: append-only lifecycle and administrative activity.
- ElectionResult: tally outputs, verification, petition/finality and ratification/approval evidence where constitutionally applicable.
- ElectionPetition: filing timestamp, evidence, status, adjudication deadline/outcome and linked contest.

Final fields, privacy model and schema must align with AI-01 conventions and Project Owner decisions.

## 9. Security and integrity requirements

- Resolve organization, actor and member identity from the authenticated server-side principal; never trust browser-supplied IDs as authorization.
- Enforce election-specific permissions and organization scope on every read and mutation.
- Prevent APPOINTED or UNCLASSIFIED positions from being used as election positions.
- Enforce Chairperson/Vice Chairperson joint-ticket integrity.
- Re-evaluate candidate eligibility at submission and at the approved final review boundary.
- Freeze voter roll at an approved cutoff; persist cutoff instant, policy/configuration version and snapshot provenance.
- Prevent duplicate voting with database-enforced uniqueness at the appropriate election/contest/voter scope.
- Consume ballot and record vote exactly once through a transaction or concurrency-safe idempotent operation.
- Separate voter identity/ballot issuance from vote-choice storage so ordinary election administrators cannot identify an individual's choice.
- Ballot tokens must be high entropy, single use, stored hashed and never logged.
- Submitted votes are immutable. Corrections, spoiled ballots, recounts and reruns require constitutional/policy authority and an auditable process.
- Audit configuration, candidate review, voter-roll changes, ballot issuance/consumption, tally, petitions and closure without recording secret vote choices in general audit logs.
- No email/SMS delivery or result publication until AI-03 notification integration and constitutional/Project Owner authority are approved.
- Use AI-01 trusted time and UTC timestamp conventions; institutional timezone is used for calendar interpretation.

## 10. Decisions still requiring explicit approval or interpretation

- Election calendar dates and University approval evidence for each cycle.
- Voter-roll cutoff and treatment of suspension, expiry, graduation, category change or data correction after freeze.
- Candidate evidence and qualifications beyond those expressly established by the Constitution and approved membership policy.
- Application review/appeal procedures where not already prescribed.
- Ballot implementation details that preserve the constitutional secret ballot, including abstention, invalid ballots and technical recovery.
- Tally verification, observers and recount procedure where not prescribed.
- Ratification/publication authority where not expressly assigned.
- Petition filing channels, evidence handling and remedies consistent with the constitutional 48-hour/seven-day requirements.
- Retention/privacy for voter-roll snapshots, ballot issuance records, vote data and audit evidence.
- Selection/appointment authority and qualifications for non-elective offices where not specified by the Constitution.

These are not permission to delay work that can be implemented safely; they are gates only for the affected policy-dependent behavior.

## 11. Implementation sequence

1. Freeze constitutional position register and title/code mapping.
2. Agree shared auth, permission, time, audit and event conventions with AI-01.
3. Model electoral cycles and IEC approval/closure.
4. Implement election configuration and controlled lifecycle transitions.
5. Implement candidate applications and eligibility decision evidence, including joint ticket.
6. Implement voter-roll preview, approval and immutable snapshot.
7. Implement secret-ballot issuance and exactly-once vote casting.
8. Implement tally verification, petitions, finality and assumption-of-office hand-off to the extent approved.
9. Integrate portal, notifications and storage through AI-03 contracts.
10. Add adversarial tests for cross-org access, duplicate ballots, stale eligibility, replay, concurrent voting, joint-ticket integrity, IEC authority/closure and secret-ballot confidentiality.

No runtime election behavior is enabled by this document.
