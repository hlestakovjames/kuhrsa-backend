# KUHRSA Appointed-Officer Governance Specification

**Status:** Project Owner-approved operational offices and appointment workflow. Constitutional oath and any expressly applicable requirements remain mandatory; no separate office-creation resolution is required for the five confirmed operational positions.  
**Owner:** KUHRSA-AI-02 — Membership & Governance  
**Implementation branch:** `ai-02/elections-backend-workflow`  
**Last reviewed:** 6 December 2026

## 1. Purpose and scope

This specification governs the four Legal Representative offices and ICT Manager. The Project Owner has confirmed all five as operational KUHRSA positions, whether or not each office is expressly named in the Constitution. It defines the Executive Board recommendation, General Assembly decision on the nominee, administrative formal appointment, appointment term, oath and system assignment sequence. Their operational status is not conditional on a separate General Assembly office-creation resolution.

It does not amend the Constitution, establish offices by itself, confer constitutional powers, or authorize a production migration.

## 2. Constitutional offices and operational system catalogue

Article VIII 8.1 recognizes nine elective positions. The Project Owner confirms that seven are currently enabled as operational positions in the system. The other two remain constitutionally recognized but are not currently operationally enabled. This system status does not abolish, amend, or reclassify those constitutional offices.

### Currently operational elective offices (7)
1. Chairperson
2. Vice Chairperson
3. Secretary General
4. Finance Director
5. Public Relations Officer
6. Legal Affairs Secretary
7. Membership and Welfare Director

Chairperson and Vice Chairperson remain a joint electoral ticket. Vice Chairperson is not a separate candidate application.

### Appointed offices (5)
1. Legal Representative — Year 1
2. Legal Representative — Year 2
3. Legal Representative — Year 3
4. Legal Representative — Year 4
5. ICT Manager

All five are **Project Owner-confirmed operational positions**. Their constitutional classification is `NOT_EXPRESSLY_LISTED` where they are not individually named in the Constitution, while `operationallyEnabled` remains true. This is not an unconfirmed-office state and does not create a separate GA office-establishment gate. The GA still approves each nominee individually.

Any constitutional office not currently enabled in the operational catalogue must remain represented in governance reference data with its constitutional identity and a separate non-operational system status. Historical position entries and assignments must be preserved. Operational status must never be presented as constitutional abolition or reclassification.

## 3. Appointment eligibility approved by the Project Owner

Every nominee must:
- Be a current Kisii University Student and a duly registered Ordinary Member.
- Have active membership and be in good standing.
- Be financially compliant and not serving a disciplinary sanction.
- Demonstrate integrity, responsibility, availability and willingness to serve.
- Accept the Constitution, applicable KUHRSA policies, confidentiality and conflict-of-interest obligations.

Additional requirements:
- Each Legal Representative must currently be in the academic year represented.
- ICT Manager may be from any academic year and must demonstrate practical ICT competence.
- No separate elective-office participation threshold is imposed by this approved appointment policy.
- This appointment policy does not waive any qualification expressly imposed by the Constitution.

The backend currently validates Student/Ordinary status, active membership, good standing, paid financial status, clear disciplinary status and the year-to-office match for Legal Representatives. ICT competence is assessed and evidenced by the Executive Board; the workflow requires an ICT competence evidence reference for the ICT Manager nomination. The workflow also captures an optional note on appointive diversity consideration under Article IX 9.10(c).

## 4. Approved authority and workflow

1. **Executive Board recommendation:** The Executive Board recruits, assesses and recommends a nominee. The recommendation must cite the Executive Board meeting/minutes/resolution reference.
2. **General Assembly decision:** The General Assembly approves or rejects the nominee. The decision must cite the General Assembly resolution reference and date. The deciding actor must be different from the recommender.
3. **Administrative formal appointment:** An authorized Admin formally appoints only a nominee with recorded General Assembly approval. Admin cannot select, substitute, or approve a nominee independently.
4. **Appointment record:** Record the appointment letter reference, appointee, office, term, dates and authorizing actors. The GA nominee-approval resolution is retained as the authority reference; Admin does not need a separate office-establishment resolution for these five confirmed positions.
5. **Oath and declaration:** Before activation, record evidence of the prescribed Oath/Affirmation of Office and the Leadership Integrity and Confidentiality Declaration.
6. **System activation:** The authorized governance administrator separately activates the pending assignment after all evidence and date checks pass.

### Status lifecycle

`RECOMMENDED → GA_APPROVED → APPOINTED → OATH_COMPLETED → PositionAssignment ACTIVE`

Alternative terminal/intermediate outcomes:
- `GA_REJECTED`: nomination rejected; it cannot be formalized.
- `WITHDRAWN`: nomination withdrawn by an authorized governance action (future workflow extension).

A formal appointment creates a PENDING PositionAssignment. It does not automatically activate permissions.

## 5. Appointment term

- Each appointed officer serves only for the remainder of the current Executive Board term.
- The appointment end date must equal the selected current Executive Board term end date.
- The appointee may be considered for reappointment by a subsequent administration, subject to a fresh recommendation and General Assembly approval.
- This implementation covers initial appointments to the approved appointed offices. A vacancy replacement must follow the applicable constitutional succession and replacement provisions. Do not use this initial-appointment endpoint for vacancy replacements until Schedule II, Part 6 has been formally interpreted for the specific office and the resulting eligibility checks are implemented.

## 6. Constitutional cross-check

The Constitution remains supreme. Relevant provisions include:

- **Article VI 6.1–6.4:** General Assembly is the supreme governing/decision-making organ; it exercises oversight and may ratify appointments where required.
- **Article VI 6.10:** General Assembly quorum is 50% for an AGM and one-third for an Ordinary or Special General Meeting. No official business without quorum.
- **Article VI 6.12:** Voting rights are held by duly registered Ordinary Members.
- **Article VII 7.2(j):** Any additional Executive Board office must be established by the General Assembly in accordance with the Constitution.
- **Article VII 7.5:** Executive Board administers Association affairs and implements General Assembly resolutions.
- **Article VII 7.14:** Contains vacancy-filling rules and restrictions on appointment/replacement eligibility.
- **Article VII 7.17 and Schedule I:** Elected and appointed office bearers must take the prescribed oath and sign the Leadership Integrity and Confidentiality Declaration before exercising office powers.
- **Article VIII 8.1:** Currently lists nine elected offices, including Academic and Research Director and Sports, Culture and Talent Director.
- **Article VIII 8.3–8.4:** General qualifications and participation thresholds are expressly framed for candidates contesting elective office.
- **Article IX 9.10(c):** Calls for the two-thirds gender principle in electoral and appointive processes where practicable.

### Constitutional alignment issues — must not be silently bypassed

1. Article VIII 8.1 continues to recognize nine elective positions. The Project Owner has clarified that seven are currently enabled as operational positions in the KUHRSA system; the remaining two are not currently activated in the system. This is an operational configuration decision, not a constitutional amendment, abolition, or reclassification. All nine constitutional positions must remain represented in the governance reference catalogue, with operational status tracked separately from constitutional status. Before enabling a currently inactive position, map its constitutional title and authority to the system position catalogue and obtain any approvals required by the Constitution. Do not describe the two inactive positions as constitutionally removed or appointed.
2. Schedule II, Part/paragraph 6 (Restriction on Succession, Appointment and Replacement) contains broad appointment/replacement language in the vacancy context. Its interaction with appointed offices, particularly year-specific Legal Representatives, requires a documented constitutional interpretation or amendment before it is treated as a blanket eligibility exemption.
3. The approved policy's no-separate-participation-threshold rule applies only insofar as no other constitutional qualification expressly governs the particular appointment.
4. The two-thirds gender principle must be considered and documented by the Executive Board/General Assembly where practicable. The current member data model does not provide a reliable basis for automatic enforcement; the application therefore records the decision evidence rather than inventing a gender field or hard-blocking nominations.
5. The five Legal Representative and ICT Manager positions are confirmed operational offices by Project Owner decision. Do not classify them as unconfirmed or block their appointment workflow because they are not individually enumerated in the Constitution. The General Assembly must still approve or reject each recommended nominee by recorded resolution; that nominee-approval resolution is the authority reference used by Admin when formalizing the appointment. This does not create a general power to invent additional offices or bypass any other express constitutional requirement.

## 7. Data and API contract

- `AppointmentNomination` stores the Executive Board recommendation, General Assembly decision, the same GA resolution as the authority reference for these five confirmed offices, formal appointment letter, oath/declaration evidence and term.
- `PositionAssignment` is created as PENDING only after GA approval and formal administrative appointment.
- Appointed assignments cannot be created through the generic direct-assignment endpoint.
- An appointed PositionAssignment cannot be activated until the linked nomination is OATH_COMPLETED and both oath/declaration evidence references exist.

Endpoints:
- `GET /governance/appointments` — `governance.appointments.view`
- `GET /governance/appointments/member-lookup?memberNumber=...` — `governance.appointments.recommend`
- `POST /governance/appointments/recommend` — `governance.appointments.recommend`
- `POST /governance/appointments/:id/ga-decision` — `governance.appointments.ga_approve`
- `POST /governance/appointments/:id/formalize` — `governance.appointments.formalize`
- `POST /governance/appointments/:id/oath` — `governance.appointments.oath_record`

Permission assignment is an AI-01 integration responsibility:
- Recommendation permission only to authorized Executive Board actors.
- GA decision permission only to the authorized General Assembly decision actor(s), never by virtue of Super Admin status alone.
- Formalization permission only to authorized Admin actor(s).
- Oath recording permission only to the designated records/authorized officer.
- No appointed office automatically receives Super Admin, System Owner, Administrator, user-management or system-security privileges.

## 8. Position-specific system roles

At formalization, Admin may attach only validated non-protected position roles. The permission catalogue must be configured to reflect approved office responsibilities. Dashboard visibility is not authorization; all API actions remain server-side permission-checked. ICT Manager is not automatically a platform administrator.

## 9. Audit and integrity

Every recommendation, decision, formal appointment and oath/declaration record is persisted and audit logged with the actor, timestamp, evidence reference and state transition. Organization scoping is mandatory. A rejected nomination cannot be formalized. A recommender cannot record the GA decision on their own recommendation. An Admin cannot formalize without GA approval; for these five confirmed positions, the recorded GA nominee-approval resolution supplies the authority reference and no separate office-establishment resolution is required.

## 10. Validation and release gates

Before merge:
- Prisma format/validate and migration review.
- Backend type-check, unit tests and integration tests for role separation, eligibility, year matching, duplicate nominations, rejection, missing GA evidence, missing constitutional authority, appointment dates, oath gate and organization isolation.
- Portal type-check, lint and production build.
- AI-01 permission mapping review.
- Project Owner/constitutional review of the discrepancies in section 6.

No production migration, merge, deployment, or real appointment is authorized by this specification.
