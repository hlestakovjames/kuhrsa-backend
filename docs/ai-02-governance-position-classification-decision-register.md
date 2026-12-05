# AI-02 Governance & Leadership — Position Classification Decision Register

**Status:** Updated from the Project Owner's latest clarification and the Revised KUHRSA Constitution, 2026. This is a policy register; no runtime policy changes are included.

## 1. Source of authority and interpretation

The Project Owner has clarified that **Vice Chairperson is the only vice position**. There are no Deputy Secretary General, Deputy Treasurer, Deputy Publicity Secretary, Deputy Organizing Secretary, or other deputy/vice offices. Such offices must not appear in the KUHRSA position register, election vacancies, seed data or governance administration UI.

The Revised KUHRSA Constitution, 2026 is the governing source for the approved offices and electoral structure. The Project Owner has additionally directed that **Organizing Secretary** be included among the elected offices.

Where the Constitution does not expressly define the selection route or appointing authority for a non-elective office, the system must not invent that authority. The `isExecutive` flag remains independent from selection method. An executive title does not automatically make a role elective.

## 2. Elective positions

Article IX, section 9.3 of the Constitution lists the elective offices. The Chairperson and Vice Chairperson are a joint ticket under sections 8.5 and 9.9. The Project Owner's clarification adds Organizing Secretary to this list.

| Position code / constitutional title | Selection method | Basis |
|---|---|---|
| CHAIRPERSON — Chairperson | ELECTIVE | Constitution, Article IX 9.3 |
| VICE_CHAIRPERSON — Vice Chairperson | ELECTIVE (joint ticket with Chairperson) | Constitution, Articles VIII 8.5 and IX 9.9 |
| SECRETARY_GENERAL — Secretary General | ELECTIVE | Constitution, Article IX 9.3 |
| TREASURER / FINANCE_DIRECTOR — Treasurer / Finance Director | ELECTIVE | Constitution, Article IX 9.3; align existing title/code during implementation |
| PUBLICITY_SECRETARY / PUBLIC_RELATIONS_OFFICER — Public Relations Officer | ELECTIVE | Constitution, Article IX 9.3; align existing title/code during implementation |
| LEGAL_AFFAIRS_OFFICER — Legal Affairs Secretary | ELECTIVE | Constitution, Article IX 9.3; align existing title/code during implementation |
| ACADEMIC_AND_RESEARCH_DIRECTOR — Academic and Research Director | ELECTIVE | Constitution, Article IX 9.3 |
| MEMBERSHIP_AND_WELFARE_DIRECTOR — Membership and Welfare Director | ELECTIVE | Constitution, Article IX 9.3 |
| SPORTS_CULTURE_AND_TALENT_DIRECTOR — Sports, Culture and Talent Director | ELECTIVE | Constitution, Article IX 9.3 |
| ORGANIZING_SECRETARY — Organizing Secretary | ELECTIVE | Explicit Project Owner clarification |

**Important:** Article IX 9.9 requires Chairperson and Vice Chairperson to be contested and elected together as one joint ticket. The election model must represent that relationship rather than treating the two offices as independent ballots.

## 3. Non-elective positions

The following existing non-deputy position is not included in the Constitution's Article IX list of elective offices and must not be enabled for election by default:

| Existing position code | Existing position | Selection classification |
|---|---|---|
| ICT_MANAGER | ICT Manager | NON_ELECTIVE — appointment route/authority not inferred |

No deputy positions are recognized in this register. Any additional office established by the General Assembly under Article VII 7.2(j) must be explicitly approved and classified before it is added to the system; it must not be assumed to exist.

## 4. Independent Electoral Commission (IEC)

Article X establishes the **Independent Electoral Commission** as an independent constitutional organ. It is constituted for an electoral cycle; it is not a permanent Executive Board committee.

The system must support the following constitutional structure:

- Seven Commissioners.
- Commissioners elect a Chairperson, Vice Chairperson and Secretary from among themselves.
- The Executive Board invites applications or nominations.
- The General Assembly approves the Commissioners.
- Commissioners assume office upon approval.
- The Commission serves for the electoral cycle and ceases to exist after final results are declared, petitions/disputes are determined and its final report is submitted to the General Assembly.
- The Commission independently manages nominations, candidate vetting and registration, electoral timelines, campaign supervision, voting, tallying, results, petitions and electoral regulations.
- Commissioner impartiality and conflict-of-interest disclosure/recusal must be enforced.

The platform should model each IEC as a separate, time-bounded commission instance linked to its electoral cycle, with its own seven-member roster, internally selected officers, approval record, permissions, activities and closure report. It must not grant permanent election powers to ordinary Executive Board members.

## 5. Implementation contract

- Keep selection method separate from `isExecutive`.
- Only positions classified ELECTIVE may be included in an election.
- Non-elective positions must not appear as election vacancies.
- No deputy positions may be seeded, displayed, assigned or offered as vacancies.
- Do not infer appointment authority, eligibility rules or ratification procedures for non-elective offices where the Constitution does not specify them.
- Chairperson/Vice Chairperson must be represented as a joint ticket.
- IEC membership and officer selection must follow Article X; the General Assembly approval record is required before commissioners receive active IEC permissions.
- IEC access must be scoped to its electoral cycle and revoked/closed after constitutional completion.
- Preserve classification provenance, approving authority and effective dates on changes.
- Any new office established under Article VII 7.2(j) requires an explicit selection classification before use.
- No database migration, seed reclassification, runtime permission grant or election activation is included in this documentation update.

## 6. Constitution-driven election requirements to carry into Elections design

- Elections are held during the period approved by the University (Article IX 9.4).
- Candidate nomination and vetting are administered by the IEC.
- Chairperson/Vice Chairperson are a joint ticket.
- Voting is by secret ballot; physical, electronic or another lawful method may be used subject to IEC and University approval (Article IX 9.13).
- Each eligible member has one vote per elective office or ticket.
- Election petitions are filed within 48 hours after results declaration and determined within seven days (Article IX 9.18).
- Final assumption of office follows final results, expiry/resolution of petitions and the prescribed oath (Article IX 9.20).

The Project Owner has clarified that **Ordinary Members means Students** in KUHRSA. Therefore, the Constitution's Article IX 9.2 reference to duly registered Ordinary Members aligns with the approved Student-only voter eligibility policy. The system must map Ordinary Member voter eligibility to the Students membership category; Alumni and Lecturers do not become eligible voters by virtue of their separate membership categories. Student four-year entitlement and other applicable constitutional qualifications remain subject to server-side verification.
