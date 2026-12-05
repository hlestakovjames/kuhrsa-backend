# AI-02 Elections Management — Source Audit and Constitution-Driven Contract

**Status:** Source audit and implementation contract. The Project Owner's latest confirmed position classification supersedes the earlier working classification; runtime and migration implementation is tracked separately in the Elections workflow PR.

## 1. Source audit

Searches of the backend default branch found no Elections module/service/controller or persisted Election, Candidate, Ballot or Vote models. Searches of the portal default branch found no election management workspace or voting UI. Elections Management is therefore not yet implemented in the inspected default-branch source. This does not rule out unmerged work on other branches.

Existing related capabilities include member identity/category/period records, the AI-02 pure membership eligibility evaluator, governance positions/terms/assignments, organization-scoped authentication and AuditLog.

The existing Position model has no explicit selection-method classification. The `isExecutive` flag is not evidence that a position is elective.

## 2. Source hierarchy and ownership

- The Revised KUHRSA Constitution, 2026 is the primary source for constitutional offices, election structure, IEC constitution and powers, ballot principles, petitions and assumption of office.
- Explicit Project Owner clarifications supplement the Constitution where given. The latest confirmed Executive Board classification is seven elective offices and four appointed Legal Representative offices; Vice Chairperson remains the only vice office and is jointly elected with Chairperson.
- Approved membership policy supplies membership-category eligibility rules, subject to any constitutional conflict being referred for owner/constitutional resolution.
- AI-02: election configuration, candidate applications, voter eligibility, voter-roll snapshots, ballot/vote workflow, results records and governance assignment hand-off.
- AI-01: authentication/session, trusted time, organization/permission enforcement, audit conventions, event infrastructure and shared cryptographic primitives.
- AI-03: notification delivery and document/file storage integrations.
- Project Owner / constitutional organs: policy decisions and any approvals reserved to them by the Constitution.

## 3. Confirmed elective Executive Board positions

The Project Owner's latest explicit confirmation supersedes the earlier ten-office working classification. The confirmed elective offices are:

1. Chairperson
2. Vice Chairperson — jointly elected with Chairperson as one ticket
3. Secretary General
4. Finance Director
5. Public Relations Officer
6. Legal Affairs Secretary
7. Membership and Welfare Director

This is seven offices but six voting contests because Chairperson and Vice Chairperson are one joint ticket. The application is made for Chairperson with a required Vice Chairperson running mate; the ticket is not split into independent applications or ballots.

There is only one vice office: Vice Chairperson. No Deputy Secretary General, Deputy Treasurer, Deputy Publicity Secretary, Deputy Organizing Secretary, or other deputy/vice office exists in the confirmed Executive Board structure.

## 4. Confirmed appointed offices and unresolved routes

The four appointed Executive Board positions are:
- Legal Representative Year 1
- Legal Representative Year 2
- Legal Representative Year 3
- Legal Representative Year 4

They are not election vacancies and must not be returned by the elective-position API. Their appointing authority, nomination/selection process, eligibility, approval/ratification and term are not yet specified. The system must not infer or automate those rules; an authorized governance decision is required before an appointment workflow is implemented.

Academic and Research Director, Sports, Culture and Talent Director, and Organizing Secretary appeared in the previous working elective register but are superseded by the Project Owner's latest confirmation. Their historical position records/assignments must be preserved, but they must not be offered as elective vacancies. ICT Manager remains non-elective and is not among the eleven confirmed Executive Board positions.

Existing position codes TREASURER, PUBLICITY_SECRETARY and LEGAL_AFFAIRS_OFFICER are retained for historical assignment compatibility while the displayed titles are aligned to Finance Director, Public Relations Officer and Legal Affairs Secretary. Do not create duplicate positions merely to preserve alternate labels.

Article VII 7.2(j) permits additional offices to be established by the General Assembly; any future office must have an explicit approval record, title, selection method, appointing/electing authority, eligibility rules and effective term before it is configured.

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

### IEC creation and constitutional constitution are separate actions

An authorized platform actor (Super Admin or another actor explicitly granted the IEC-setup permission) may create an IEC workspace/record for a defined upcoming electoral cycle. This is a technical setup action only; it does not appoint Commissioners, constitute the IEC under the Constitution, grant electoral authority, or permit the creator to select its internal officers.

The setup workflow must preserve the constitutional sequence:
1. Create the electoral-cycle IEC workspace in a non-operational `SETUP` state.
2. Record that the Executive Board has issued the invitation for applications/nominations; the system may support the recordkeeping but does not transfer the invitation authority to the creator.
3. Record seven proposed Commissioner nominations/applications and their supporting approval evidence.
4. Record General Assembly approval of the seven Commissioners. The IEC must not become operational and Commissioners must not receive IEC operational permissions before this approval is recorded.
5. After approval, mark the IEC constituted/active and enable its cycle-scoped operational permissions.
6. Record the Commissioners' internal election of IEC Chairperson, Vice Chairperson and Secretary; these offices are not assigned by the platform creator or Executive Board.
7. Close the IEC only after the constitutional closure conditions are satisfied: final results, resolution of petitions/disputes and submission of the final report to the General Assembly.

The creator may retain technical access to the workspace according to assigned system permissions, but creation grants no IEC decision-making authority. The system must record creator, timestamps, organization, electoral cycle, state transitions, approval evidence and actors responsible for each constitutional action. A Super Admin or setup actor must not bypass the General Assembly approval gate or grant themselves IEC operational authority by creating the record.

## 6. Electoral control and authority boundaries

The Constitution's allocation of authority must be reflected in both the operating model and application permissions. **The IEC is the independent operational controller of the election process for its electoral cycle.** The system must not place election administration under the ordinary Executive Board, an individual executive officer, a general system administrator or the Project Owner acting outside constitutional authority.

| Actor / organ | Constitutional role | System authority boundary |
|---|---|---|
| Independent Electoral Commission (IEC) | Independent constitutional organ responsible for administering the electoral process under Article X | Owns operational election administration within its approved cycle: nominations, candidate vetting/registration, electoral timetable administration, campaign supervision, voting, tallying, results, petitions and electoral regulations. Its permissions are cycle-scoped and auditable. |
| Executive Board | Invites applications/nominations for the seven Commissioner positions (Article X 10.6) | May initiate the Commissioner recruitment/invitation process. This does not confer authority to select/approve Commissioners, control ballots, alter results or administer the election. |
| General Assembly | Approves the seven Commissioners (Article X 10.6); may establish additional offices under Article VII 7.2(j) | Approval must be recorded before Commissioners assume office and receive active IEC permissions. Additional offices require a recorded General Assembly decision and classification. |
| University | Approves the election period (Article IX 9.4); election method is subject to IEC and University approval (Article IX 9.13) | Store the relevant approval/evidence and enforce the approved election period and permitted voting method. The University is not represented as the day-to-day election administrator by this design. |
| Ordinary Members (Students) | Exercise the franchise in accordance with Article IX and the clarified membership rule | May apply/contest where qualified and cast their own eligible ballots. They do not administer election configuration or access other voters' choices. |
| Project Owner / system administrators (including Super Admin) | Product/system stewardship; no independent constitutional election office is created by software ownership | Super Admin may be granted access to the Elections module and its administrative views for visibility, oversight, support and platform administration, subject to assigned permissions and privacy safeguards. Such access does **not** confer constitutional authority or IEC decision-making powers: Super Admin must not independently nominate/vet candidates, approve the voter roll, issue or alter ballots, cast votes for others, tally/ratify results, decide petitions, appoint/remove Commissioners or override IEC decisions. Any separately approved technical support action must be narrowly scoped, auditable and must not change electoral outcomes. |

**Control rule:** the application must distinguish (a) system administration and module access, (b) constitutional election authority and (c) membership/governance administration. A platform Super Admin may have access to Elections, including approved read/oversight and technical administration capabilities, but is not automatically an IEC member and does not acquire IEC decision-making authority. Access and authority are separate permission dimensions. Any privileged technical mutation must be explicitly permissioned, purpose-limited and audited; it must not permit unilateral changes to electoral decisions or outcomes. The IEC's authority is active only after General Assembly approval of its membership and ends with constitutional closure of that electoral cycle.

No Executive Board member, candidate, incumbent or platform administrator may unilaterally change a frozen voter roll, ballot, vote, tally or result. Corrections and exceptional interventions must follow the Constitution, IEC authority and any approved dispute process, with immutable audit evidence. The software must not invent an appeal body or override authority where the Constitution does not specify one.

## 7. Constitution-driven election workflow and safeguards

- Elections are held during the period approved by the University (Article IX 9.4).
- Candidate nomination and vetting are administered by the IEC.
- Chairperson and Vice Chairperson nominations/election must be represented as one joint ticket, not independent contests (Articles VIII 8.5 and IX 9.9).
- Voting is by secret ballot. Physical, electronic or another lawful method may be used subject to IEC and University approval (Article IX 9.13).
- Each eligible member has one vote per elective office or ticket (Article IX 9.13).
- Election petitions are filed within 48 hours after results declaration and determined within seven days (Article IX 9.18).
- Assumption of office follows final results, expiry/resolution of petitions and the prescribed oath (Article IX 9.20).
- The system must distinguish tally completion from final results, petition resolution, oath and assumption of office. It must not automatically publish or activate elected assignments merely because votes have been tallied.
- The IEC's final report and closure are part of the constitutional lifecycle (Article X).

## 8. Membership eligibility and meaning of Ordinary Member

The Project Owner has clarified that **Ordinary Members means Students** in KUHRSA. Accordingly, the Constitution's Article IX 9.2 reference to duly registered Ordinary Members is consistent with the approved Student-only voting policy; it does not create a separate Alumni or Lecturer voter class.

For election eligibility, Ordinary Member status must map to the Students membership category. Students remain subject to the four-year maximum and verified entitlement, together with applicable constitutional candidate qualifications. Alumni membership requires confirmed graduation. Alumni and Lecturers are not eligible to vote or contest elective executive positions under this clarified rule.

Eligibility must be evaluated server-side against authoritative records and the policy version applicable to the election. Do not silently use financial arrears, generic good-standing or disciplinary labels as election disqualifiers without explicit approval.

## 9. Proposed domain model (not schema-frozen)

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

## 10. Security and integrity requirements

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

## 11. Decisions still requiring explicit approval or interpretation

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

## 12. Implementation sequence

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
