# AI-02 Governance & Leadership — Position Classification Decision Register

**Status:** Source audit and approval register; no runtime policy changes.

## 1. Current model gap

The existing Position model distinguishes executive status through isExecutive, but does not record whether a position is elected or appointed. Existing assignment creation validates organization, member/position/term existence, dates and assignment conflicts, but does not enforce a selection route or the member's current membership eligibility. Assignment activation also needs a final eligibility and authority check.

The isExecutive flag must remain independent from selection method. An executive title does not automatically mean the role is elective.

## 2. Position register

| Position code | Existing position | Selection method | Decision status |
|---|---|---|---|
| CHAIRPERSON | Chairperson | UNCLASSIFIED | Owner decision required |
| VICE_CHAIRPERSON | Vice Chairperson | APPOINTED | Vice-position clarification; formal matrix confirmation |
| SECRETARY_GENERAL | Secretary General | UNCLASSIFIED | Owner decision required |
| DEPUTY_SECRETARY_GENERAL | Deputy Secretary General | APPOINTED (proposed) | Confirm whether “vice positions” includes this Deputy |
| TREASURER | Treasurer | UNCLASSIFIED | Owner decision required |
| DEPUTY_TREASURER | Deputy Treasurer | APPOINTED (proposed) | Confirm whether “vice positions” includes this Deputy |
| PUBLICITY_SECRETARY | Publicity Secretary | UNCLASSIFIED | Owner decision required |
| DEPUTY_PUBLICITY_SECRETARY | Deputy Publicity Secretary | APPOINTED (proposed) | Confirm whether “vice positions” includes this Deputy |
| ORGANIZING_SECRETARY | Organizing Secretary | UNCLASSIFIED | Owner decision required |
| DEPUTY_ORGANIZING_SECRETARY | Deputy Organizing Secretary | APPOINTED (proposed) | Confirm whether “vice positions” includes this Deputy |
| LEGAL_AFFAIRS_OFFICER | Legal Affairs Officer | UNCLASSIFIED | Owner decision required |
| LEGAL_REPRESENTATIVE_YEAR_1 | Legal Representative – Year 1 | UNCLASSIFIED | Owner decision required |
| LEGAL_REPRESENTATIVE_YEAR_2 | Legal Representative – Year 2 | UNCLASSIFIED | Owner decision required |
| LEGAL_REPRESENTATIVE_YEAR_3 | Legal Representative – Year 3 | UNCLASSIFIED | Owner decision required |
| LEGAL_REPRESENTATIVE_YEAR_4 | Legal Representative – Year 4 | UNCLASSIFIED | Owner decision required |
| ICT_MANAGER | ICT Manager | UNCLASSIFIED | Owner decision required |

## 3. Proposed safe implementation contract

- Introduce explicit ELECTIVE, APPOINTED and temporary UNCLASSIFIED values.
- Existing records migrate to UNCLASSIFIED; no implicit election eligibility.
- Elections can include only ELECTIVE positions.
- Appointment workflow can use only APPOINTED positions.
- Assignment activation revalidates member eligibility and route, rather than trusting an old pending assignment.
- Preserve selection method and approval evidence on historical election/appointment records.
- Classification changes after elections or assignments exist require a dedicated audited change path.
- No appointment member-category or qualification matrix is inferred.
- No candidate restriction is inferred from financial arrears, disciplinary status or generic good-standing fields.

## 4. Decisions requested

- PO-GOV-01: confirm whether all four Deputy roles are appointed, in addition to Vice Chairperson.
- PO-GOV-02: classify Chairperson, Secretary General, Treasurer, Publicity Secretary, Organizing Secretary, Legal Affairs Officer, Legal Representatives Years 1–4 and ICT Manager as ELECTIVE or APPOINTED.
- PO-GOV-03: define member categories and qualifications for appointed roles.
- PO-GOV-04: define appointing, approving and ratifying authorities for each appointed role.
- PO-GOV-05: define voter-roll cutoff and treatment of eligibility changes after freeze.
- PO-GOV-06: confirm any further candidate disqualifications.

No database migration, seed reclassification, runtime assignment activation or permission grant is included.
