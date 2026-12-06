# AI-02 Elections and IEC API implementation contract

Status: implementation branch; review required. No migration is applied to a live database.

## Ownership
- AI-02 owns election-cycle and candidate application workflows, IEC workspace lifecycle, constitutional membership eligibility evaluation, and audit records.
- AI-01 owns shared authentication, permission assignment conventions and platform identity/role foundations.
- The General Assembly remains the constitutional authority to approve the seven proposed Commissioners.
- The seven Commissioners elect their own internal Chairperson, Vice Chairperson and Secretary.
- Ordinary Super Administrator and Administrator roles do not confer IEC decision authority. The System Owner is a distinct protected platform authority and retains the existing owner-level guard and permission bypass; the System Owner must not be classified as an ordinary Administrator or Super Administrator. This exception does not create an approved Commissioner appointment or bypass service-level Commissioner/member-link checks.

## Time handling
- Election invitation, approval and nomination-window date inputs without an explicit offset are interpreted in the institutional `Africa/Nairobi` timezone (UTC+03:00), then stored as UTC instants by the database.
- Explicitly offset ISO-8601 inputs retain their supplied instant. Browser-local timezone is not treated as the institutional timezone.

## Persisted records
- `ElectionCycle`: organization-scoped cycle, nomination window, election status, ballot method and University approval evidence.
- `ElectoralCommission`: one per cycle; SETUP, AWAITING_GA_APPROVAL, ACTIVE, CLOSURE_PENDING, CLOSED.
- `ElectoralCommissioner`: exactly seven proposed names before GA submission; optional member-number linkage when a Commissioner has a KUHRSA member account.
- `ElectionApplication`: member-owned application, selected elective Position, optional running-mate member for the Chairperson joint ticket, status, IEC review audit and persisted candidate/running-mate eligibility policy version, evaluation time and reason-code evidence.
- `ElectionVoterRollSnapshot` and `ElectionEligibleVoter`: one immutable, organization-scoped Student voter-roll snapshot per cycle, with cutoff, membership-policy version, approval reference, aggregate counts, SHA-256 integrity hash and protected eligible-member references.

## IEC workflow
1. Authorized setup actor creates the election cycle and non-operational IEC workspace.
2. Setup actor records the Executive Board invitation reference/date.
3. Exactly seven proposed Commissioner names are recorded. Optional KUHRSA member numbers are resolved within the same organization.
4. Setup actor submits the workspace for GA approval. IEC status becomes AWAITING_GA_APPROVAL.
5. A different actor records the GA resolution reference/date. Ordinary Super Administrator and Administrator privileges do not confer GA/IEC authority. The distinct System Owner retains the protected owner-level exception in the platform guards; this is not an ordinary administrator grant and does not make the System Owner a Commissioner. The creator-separation check and recorded-resolution evidence checks still apply. IEC status becomes ACTIVE and the seven nominations become APPROVED.
6. Approved Commissioners elect their own internal officers. The acting user must be linked to one of the approved Commissioner member records; each office requires a Commission meeting/resolution reference; one Commissioner cannot hold multiple internal offices.
7. An approved Commissioner may open nominations only after all three internal offices are recorded, with University election-period approval evidence and a valid nomination window.

## Member application workflow
- Member endpoints require an authenticated linked member account.
- The member portal loads open cycles and Positions whose selection method is explicitly ELECTIVE.
- Candidate eligibility is evaluated with `evaluateMembershipEligibility` and policy version `KUHRSA-MEMBERSHIP-ELIGIBILITY-1`.
- Candidate and running mate must be Student members, active, account-active, have a current active MembershipPeriod and have VERIFIED four-year entitlement.
- Student entitlement defaults to UNVERIFIED. Membership staff can record VERIFIED or LIMIT_REACHED only with an evidence reference using `POST /members/:id/student-entitlement` and `membership.verification.verify`.
- Chairperson is submitted as one joint ticket with a running mate. Vice Chairperson cannot be applied for separately.
- The backend revalidates the candidate and running mate at IEC approval.
- IEC queue/review routes require an active IEC and an actor linked to one of its approved Commissioner member records.

## Routes

### Administrative / IEC setup
- `GET /elections/cycles` — requires `elections.elections.view`.
- `POST /elections/cycles` — requires `elections.elections.create`.
- `POST /elections/cycles/:id/commission` — requires `elections.iec.setup`.
- `GET /elections/commissions/:id` — requires `elections.elections.view`.
- `POST /elections/commissions/:id/commissioners` — requires `elections.iec.setup`; exactly seven entries.
- `POST /elections/commissions/:id/submit-for-ga-approval` — requires `elections.iec.setup`.
- `POST /elections/commissions/:id/ga-approval` — requires `elections.iec.approval.record` for ordinary users and a separate actor from the IEC setup creator. Ordinary Super Administrator/Administrator roles cannot use their platform role as decision authority. The protected System Owner retains the distinct owner-level guard/permission exception; this does not confer Commissioner status.
- `POST /elections/commissions/:id/internal-leadership` — requires `elections.iec.commissioner`; approved Commissioner only. Requires selected approved Commissioner, office, election date, resolution reference, attendees and votes-for/against/abstentions; vote counts must reconcile. The system records the certified collective decision without imposing an unapproved quorum or majority threshold. Requires selected approved Commissioner, office, election date, resolution reference, attendees and votes-for/against/abstentions; vote counts must reconcile. The system records the certified collective decision without imposing an unapproved quorum or majority threshold.
- `POST /elections/cycles/:id/open-nominations` — requires `elections.iec.commissioner`; approved Commissioner, University approval evidence and ordered nomination/campaign/voting windows required.
- `GET /elections/cycles/:id/applications` — requires `elections.candidates.view`; active IEC required.
- `POST /elections/applications/:id/review` — requires `elections.candidates.review`; approved Commissioner only.
- `POST /elections/cycles/:id/voter-roll/freeze` — requires `elections.voters.roll.freeze`; active approved Commissioner, closed nomination window, completed candidate vetting, approved election period, cutoff and voting timetable required.
- `POST /elections/cycles/:id/ballot-method` — requires `elections.iec.commissioner`; records the method selected by the IEC with separate IEC resolution and University approval evidence.
- `POST /elections/cycles/:id/start-campaign` — requires an active approved Commissioner, approved voter roll, approved ballot-method evidence, completed vetting and current campaign window.
- `POST /elections/cycles/:id/open-voting` — requires an active approved Commissioner and current voting window. PHYSICAL mode only; ELECTRONIC is explicitly blocked until the secret-ballot engine is implemented and reviewed.
- `POST /elections/cycles/:id/close-voting` — requires an active approved Commissioner and the configured voting end time to have passed; moves the cycle to TALLY_PENDING.
- `GET /elections/cycles/:id/voter-roll` — requires `elections.voters.roll.view`; active approved Commissioner; returns summary/hash only, never member identities.

### Member-facing
- `GET /elections/member/eligibility`
- `GET /elections/member/open-cycles`
- `GET /elections/member/elective-positions`
- `GET /elections/member/running-mate?memberNumber=...`
- `GET /elections/applications/mine`
- `POST /elections/cycles/:id/applications`

### Membership-owned eligibility evidence
- `GET /members/student-entitlement/lookup?memberNumber=...` — requires `membership.members.view`; returns a limited Student entitlement record.
- `POST /members/:id/student-entitlement` — requires `membership.verification.verify`; accepts UNVERIFIED, VERIFIED or LIMIT_REACHED; evidence reference required for VERIFIED/LIMIT_REACHED.

## Permission registration for AI-01
Registered in the seed catalogue. `elections.iec.setup` is granted to the Super Administrator and Administrator system roles; constitutional decision permissions are not granted to either role:
- `elections.iec.setup`
- `elections.iec.approval.record`
- `elections.iec.commissioner`
- `elections.iec.close`
- `elections.voters.roll.view`
- `elections.voters.roll.freeze`

AI-01 must assign GA approval permission only to the authorized GA actor(s), and Commissioner permission only to the appointed Commissioners (or their verified account links). The existing broad Super Administrator visibility permission is not accepted as constitutional authority.

## Voter-roll freeze safeguards
- Freeze is a one-time operation per election cycle; the unique cycle relation and transaction prevent a second snapshot.
- The nomination, campaign and voting windows are captured together when nominations open and must be sequential: nominations close no later than campaign start, campaign ends no later than voting start, and voting end follows voting start. Dates without explicit offsets are interpreted in `Africa/Nairobi`. The voter-roll cutoff must be after nominations close, not in the future, and no later than the configured voting start.
- Candidate vetting must have no unresolved submitted/review/clarification applications and at least one approved candidate.
- Every Student is evaluated server-side using the canonical membership eligibility policy at the cutoff instant. The portal cannot submit or edit the eligible-member list.
- Eligible member references are stored in a protected relation; summary endpoints expose only counts, policy version, approval reference and integrity hash.
- The hash is deterministic over cycle, cutoff, policy version and sorted eligible member IDs. General audit records contain the hash and counts, not voter choices.

## Campaign and voting stage controls
- The IEC must record a ballot method with separate IEC resolution and University approval evidence after the voter roll is frozen.
- Campaign start is blocked until the campaign window is active, candidate vetting is complete, an approved candidate exists, the voter roll is frozen and ballot-method evidence is recorded.
- Voting can be marked open only inside the approved voting window and only for the PHYSICAL method. This is a timetable/status control for an externally administered secret-ballot process; the portal does not issue ballots or record votes.
- ELECTRONIC method approval can be recorded, but opening electronic voting is explicitly blocked until anonymous ballot storage, identity-choice separation, replay prevention and exactly-once vote recording are implemented and reviewed.
- Voting closure is allowed only after the approved end time and moves the cycle to TALLY_PENDING.

## Remaining / deliberately unavailable election capabilities
- **Electronic ballot engine:** not implemented. Anonymous ballot storage, identity-choice separation, replay prevention, exactly-once vote recording, independent security review and University approval remain required before electronic voting can be enabled.
- **Physical ballot casting:** administered outside the portal. The portal records approved timetable/status, external tally evidence and results; it does not issue or count physical ballots.
- **Tie resolution:** the handoff rejects tied positions. The Constitution/approved IEC regulations must define the lawful resolution or rerun process before a tied result can proceed.
- **Commissioner account association:** nominees without a linked KUHRSA member account cannot authenticate as Commissioners; an approved identity-linking workflow remains needed. Internal officer-election evidence is recorded as a collective result certified by an authenticated Commissioner; the platform does not independently verify the underlying meeting or ballot.
- **Operational readiness:** permission catalogue registration/assignment by AI-01, automated tests, Prisma validation, migration rehearsal, CI on an integration base, and Project Owner approval remain outstanding.
- **Production role grants, database migration execution, merge and deployment** remain outside this branch's authority and have not been performed.

The system does not silently infer ballot methods, tie remedies, appointment authority, or election powers from the portal mock.


## Tally, petitions and final-results workflow (AI-02 implementation)

- After physical voting closes, an approved Commissioner records the externally conducted tally using a source/evidence reference and IEC resolution reference. The backend does not accept ballots or derive vote totals from voter identities.
- Tally records contain per-position candidate application IDs and vote totals, plus valid/invalid ballot totals. Every approved candidate for every approved elective position must be represented. Vote totals are validated as non-negative integers and cannot exceed the frozen eligible voter count.
- Declaring a tally moves the cycle from TALLY_PENDING to PETITIONS and starts the constitutional 48-hour petition window.
- A petition may be filed by an authenticated member who is either on the frozen voter roll or is an approved candidate in that cycle. The filing endpoint requires grounds and an evidence reference. It rejects submissions after 48 hours from tally declaration.
- Petition determination requires the seven approved Commissioners to each record either NO_CONFLICT or RECUSED for that petition. A recused Commissioner cannot record the determination. The determination must cite the Commission resolution and record the decision text and timestamp.
- The seven-day constitutional determination target is measured from petition filing. A late determination is still recorded and explicitly flagged in the audit event rather than blocked and left unresolved.
- Final results require expiry of the full 48-hour petition window, resolution of every filed petition, an active Commissioner action and a final Commission resolution reference.
- The API does not prescribe petition remedies, voting method, recount rules, adjudication quorum or substantive grounds/outcomes beyond what is provided by the Constitution and valid IEC regulations. Those remain governed by the Commission and constitutional instruments.
- Tally/petition endpoints are implemented in the backend and integrated into the Elections portal branch. Focused winner-resolution tests are present; broader service tests, Prisma validation and CI remain outstanding. AI-01 must register and assign the required read permissions. No migration has been applied to a live database.

### New routes
- POST /elections/cycles/:id/tally — active approved Commissioner records external tally evidence and results.
- GET /elections/cycles/:id/tally — authorized Elections viewer reads the declared tally.
- POST /elections/cycles/:id/petitions — authenticated candidate/voter files within 48 hours.
- GET /elections/cycles/:id/petitions — Elections petitions view permission; Commissioner context is checked.
- POST /elections/petitions/:id/conflict-declaration — Commissioner records NO_CONFLICT or RECUSED and reason.
- POST /elections/petitions/:id/determination — non-recused Commissioner records the Commission's resolution-backed determination after all seven declarations.
- POST /elections/cycles/:id/finalize-results — active Commissioner records final-results resolution after the petition window and all petitions are resolved.

### Required permission catalogue additions for AI-01
- elections.petitions.view — view petitions and conflict declarations.
- Existing elections.iec.commissioner — tally declaration, conflict declaration, determination recording and final-results transition. Must remain assigned only to approved Commissioners, not general Super Administrators by virtue of visibility.


## Oath, assumption and IEC closure
- After FINAL_RESULTS, an approved Commissioner records completion of the prescribed oath with an evidence reference. This advances the cycle to OATH_PENDING.
- A separate assumption-of-office record requires the oath evidence and advances the cycle to ASSUMED. It stores the assumption evidence reference and timestamp.
- Existing IEC closure remains gated on ASSUMED and a final report reference to the General Assembly. Closure proceeds through CLOSURE_PENDING to CLOSED.
- These endpoints record constitutional evidence and state transitions; they do not create office-bearer assignments or infer term dates. The governance assignment workflow must consume the confirmed assumption record through its own approved process.

## Member petition filing
- GET /elections/member/petition-cycles lists only cycles whose 48-hour petition window is currently open.
- POST /elections/cycles/:id/petitions files a petition. Backend checks the authenticated member against the frozen voter roll and approved candidate applications; the client cannot assert candidate/voter status.
- Read-only petition access (elections.petitions.view) is deliberately separate from IEC decision authority. Super Administrator oversight does not grant conflict declaration, petition determination or final-results powers.


## Governance & Leadership handoff after assumption
- ElectionCycle now stores the final-results Commission resolution reference. PositionAssignment can retain a source ElectionApplication reference, preserving traceability from an office-bearer assignment back to the election application that produced it.
- POST /governance/assignments/from-election is protected by the existing governance.assignments.create permission. It accepts an election cycle, an existing leadership term, explicit assignment start/end dates and the application IDs proposed as winners.
- The backend accepts only cycles in ASSUMED state with final-results resolution, oath evidence and assumption evidence recorded.
- The supplied application IDs must exactly match the unique highest-vote candidate for every position in the recorded tally. A tie blocks handoff and requires an IEC resolution before proceeding.
- The Chairperson application is treated as a joint ticket: the approved running mate receives the Vice Chairperson assignment using the configured VICE_CHAIRPERSON position. No other deputy positions are created.
- The term and assignment dates are explicitly supplied by the authorized governance actor. The backend checks that dates fit inside the selected term; it does not invent term dates or appointment authority.
- The handoff creates PENDING PositionAssignment records only. Existing governance.assignments.activate and active-term/date checks remain a separate authorization and workflow. No role is auto-granted as a side effect.
- Every created assignment stores sourceElectionApplicationId and an audit record with the election cycle, resolution and assumption evidence references.
- GET /governance/election-handoffs and GET /governance/election-handoffs/:cycleId/tally provide a minimal governance-scoped read model protected by the dedicated governance.election-handoffs.view permission; creating the assignments remains protected by governance.assignments.create. This avoids requiring governance users to receive the broader elections.elections.view permission simply to prepare a handoff.
- IEC closure changes the Commission status only; the ElectionCycle remains ASSUMED, preserving the evidence gate for governance handoff even after Commission closure.
- This is a controlled transition into the existing Governance assignment register, not an automatic appointment or role activation.


### AI-01 permission integration
- Register `governance.election-handoffs.view` in the shared permission catalogue and assign it only to authorized governance actors who need to prepare election handoffs. Keep `governance.assignments.create` separate for the actual pending-assignment creation action.


### Handoff concurrency safeguard
- Election-to-governance duplicate and overlapping-assignment checks execute inside the same serializable database transaction as pending assignment creation. This prevents concurrent handoff requests from relying on stale preflight reads. A database serialization conflict must be retried by the caller as a fresh request; it must not be treated as a successful handoff.


## Authoritative IEC platform-administration boundary

Platform Administrators are not excluded from all IEC functionality.

- Super Administrator and ordinary Administrator may create and prepare the technical IEC workspace through `elections.iec.setup`.
- Setup includes creating the IEC workspace, entering proposed Commissioner details and submitting the proposed composition for General Assembly consideration. This does not constitute the IEC, approve its members, or confer Commissioner authority.
- The setup permission is protected from assignment to ordinary custom roles. It is granted through the controlled system-role mapping; Super Administrator and Administrator may use it for setup.
- The protected System Owner retains the existing platform-owner authority.
- IEC decision and operational routes remain protected by `IecAuthorityGuard`, explicit permissions and service-level checks for an approved Commissioner. This includes candidate vetting, internal Commission decisions, ballot controls, voter-roll freeze, tally, petition determinations, final results, oath/assumption and closure.
- General Assembly approval is a separate constitutional act. Platform administrators cannot approve the IEC on behalf of the General Assembly or acquire that authority from their platform role.
- The `elections.iec.approval.record`, `elections.iec.commissioner`, `elections.iec.close` and voter-roll freeze permissions remain protected from ordinary custom-role delegation and must be assigned only through the appropriate constitutional authority mapping.

The permission seed removes and withholds IEC Commissioner, General Assembly approval, closure, voter-roll-freeze, candidate-review, eligibility-management, voter-management, voting-management and result-finalization decision grants from the Super Administrator role. Re-running the seed removes legacy decision grants as well as preventing new ones. The same decision permissions are removed from the ordinary Administrator role and omitted from its default grant list. The separate `elections.iec.setup` permission is available to both Super Administrator and ordinary Administrator for technical workspace preparation; it does not constitute the IEC or grant operational authority.

The Secretariat and Governance controller permission decorators were aligned with the canonical permission catalogue; Member Services now has dedicated read/manage/catalogue permissions with separate read and mutation access.


### Collective IEC internal-officer election evidence

The current internal-officer endpoint accepted one actor's selected Commissioner and a free-text minutes reference. That is insufficient to represent or verify the collective election required by the Constitution. The endpoint now fails closed with `IEC_INTERNAL_ELECTION_EVIDENCE_CONTRACT_REQUIRED`, and the portal no longer offers an assignment form. It remains unavailable until the collective decision record, evidence linkage and applicable voting/quorum rules are approved and implemented. No office assignment is made by the setup creator or platform administrator.





## Confirmed Executive Board position catalogue update

The Project Owner's latest confirmed classification supersedes the previous ten-elective-office working list.

Seven offices are elective: Chairperson, Vice Chairperson, Secretary General, Finance Director, Public Relations Officer, Legal Affairs Secretary, and Membership and Welfare Director. Chairperson and Vice Chairperson remain one joint ticket, represented by the Chairperson application plus its required Vice Chairperson running mate.

Four Legal Representative offices (Years 1–4) are appointed and are classified with the explicit APPOINTED position-selection method. They are not returned by the elective-position API and cannot receive candidate applications through Elections.

Academic and Research Director, Sports, Culture and Talent Director, and Organizing Secretary are removed from the active position catalogue: their records are retained with status INACTIVE, preserving historical assignments and references while preventing new selection or election use. ICT Manager is classified as APPOINTED and is not an election vacancy. Its appointment authority and procedure require an approved governance decision. Existing position records and historical assignments are preserved. Existing Treasurer, Publicity Secretary and Legal Affairs Officer codes are retained to avoid duplicate records while their displayed titles are aligned to Finance Director, Public Relations Officer and Legal Affairs Secretary.

The appointment authority, process, eligibility and term for the four Legal Representatives remain unresolved. The Elections implementation does not infer or automate those decisions.
