# AI-01 — GA and IEC Authority Permission Integration

**Status:** Implementation branch in progress; GA actor mapping awaits AI-02 confirmation.  
**Owner:** KUHRSA-AI-01 — Authentication, Authorization & Platform Foundations  
**Integration base:** `ai-02/elections-backend-workflow`  
**Implementation branch:** `ai-01/iec-commissioner-authority-resolution`

## 1. Governing boundary

Platform administration is not constitutional decision authority.

- Administrator and Super Administrator may prepare the technical IEC workspace through `elections.iec.setup`.
- GA approval requires a separate, explicit `GA_IEC_APPROVAL_AUTHORITY` assignment.
- IEC operational permissions are derived from the approved Commissioner roster and the authenticated member-account relationship.
- System Owner status preserves the platform-owner exception in the shared permission layer. It does not automatically establish GA authority or Commissioner appointment.
- A person who also holds an ordinary platform role may exercise a constitutional function only when the separate GA authority assignment or approved Commissioner relationship is present. The protected System Owner platform exception remains separate and does not create either constitutional role.

## 2. Permission mapping

| Permission | Effective source | Boundary |
| --- | --- | --- |
| `elections.iec.setup` | Administrator and Super Administrator system-role grants; System Owner retains platform-owner bypass | Technical setup only. Protected from custom-role and position-derived inheritance. |
| `elections.iec.approval.record` | `GA_IEC_APPROVAL_AUTHORITY` | Explicit GA authority required. The role receives only the IEC GA approval permission and read-only `elections.elections.view`; no users are automatically assigned. |
| `elections.iec.commissioner` | Dynamically derived `IEC_COMMISSIONER` effective role | Requires an approved Commissioner row, active Commission, active linked Member and authenticated active User. Never assigned from a name or email. |
| `elections.iec.close` | Dynamically derived Commissioner authority | Remains available during `CLOSURE_PENDING`; disappears when the Commission is closed or the appointment is no longer approved. |
| `elections.voters.roll.freeze` | Dynamically derived Commissioner authority | Active Commission and approved linked Commissioner required. |
| `elections.candidates.review` | Dynamically derived Commissioner authority | Active Commission and approved linked Commissioner required. |
| `elections.elections.view` | Read-only platform access and `GA_IEC_APPROVAL_AUTHORITY` | GA IEC decision recorders can inspect pending submissions; read access does not confer approval or Commissioner authority. |
| `governance.election-handoffs.view` | Separate governance read-only permission | Must remain distinct from IEC decision permissions. Its catalogue/controller contract is still an AI-02 coordination dependency; the current Elections branch uses `governance.assignments.view` for handoff reads. |

For non-System-Owner principals, the shared authorization guard reads the permission metadata on the route and requires the matching constitutional authority role. The pre-existing System Owner platform exception remains separate. A GA authority role does not satisfy Commissioner routes, and a Commissioner appointment does not satisfy GA approval routes.

## 3. GA authority assignment and revocation

The new seeded `GA_IEC_APPROVAL_AUTHORITY` role is separate from `GENERAL_ASSEMBLY_DECISION_AUTHORITY`, which remains limited to appointed-officer GA decisions. Both role codes are reserved against custom-role spoofing.

Its assignment is not available through ordinary Administrator/Super Administrator role management. More importantly, **the GA IEC assignment API is currently disabled and fails closed**, including when a caller supplies a free-text authority reference. It returns `GA_IEC_AUTHORITY_SOURCE_NOT_CONFIGURED` until AI-02 identifies and integrates the authoritative decision-recorder source and its validity/withdrawal rules.

The existing protected System Owner custodian path is not sufficient by itself: a custodian-supplied string is auditable but cannot prove that the target is constitutionally authorized. Once the authoritative governance contract is available, the assignment workflow must validate that source, require an active target account, record the validated authority reference, enforce its effective period, and audit assignment/revocation. The protected System Owner remains the platform assignment custodian, not a GA decision-maker merely by virtue of that role.

The revocation path remains protected: only the System Owner custodian may revoke an existing GA authority assignment, and revocation sets `revokedAt`; normal authentication role loading excludes revoked or expired assignments.

**Evidence limitation:** the current schema has no authoritative GA decision-recorder registry/resolution entity against which the backend can validate the person's constitutional eligibility or authority period. AI-02 must identify that source/process before assignment can be enabled.

No person or account has been assigned by this implementation. Until the authoritative source and withdrawal/expiry process are integrated, the GA IEC role remains unassigned and the assignment API remains fail-closed.

## 4. Commissioner permission derivation and invalidation

The authenticated user's effective roles are recalculated from the database when the JWT strategy reloads the user. An effective `IEC_COMMISSIONER` role is added only when all of the following hold:

- The authenticated User account is active.
- The Member record is linked through the authoritative `Member.userId` foreign key to that User, and the User, Member and Commissioner roster entry belong to the same KUHRSA organization.
- The Member record is active and its activation status is `COMPLETED` or explicitly `NOT_REQUIRED`.
- The Commissioner row references that exact Member record.
- The Commissioner row status is `APPROVED`.
- The associated Electoral Commission is `ACTIVE` or `CLOSURE_PENDING`.

Names, display names, editable profile fields and email addresses are not used to establish this relationship.

Consequences:

- Proposed, unlinked or removed Commissioners receive no operational permission.
- An approved Commissioner receives permissions after their Member record is linked to an active User account.
- Suspending the Member or User, moving Member activation to a pending/expired state, removing the account link, withdrawing/removing the Commissioner appointment, or closing the Commission removes the effective role on the next authenticated request.
- During `CLOSURE_PENDING`, only `elections.iec.close` remains effective.
- No persistent `IEC_COMMISSIONER` UserRole assignment is created; generic role management cannot create or revoke this synthetic role. Any legacy or manually persisted `IEC_COMMISSIONER` assignment is filtered out of effective roles and cannot grant access.

The Elections service continues to verify the actor against the specific Commission roster for the requested operation. The effective role is an authorization-layer gate, not a replacement for domain checks.

## 5. Inheritance and delegation protections

Protected election authority permissions are filtered from both custom roles and position-derived roles in effective-role resolution. The permission-management service also rejects assignment of protected IEC and decision permissions to ordinary custom roles.

The synthetic `IEC_COMMISSIONER` role code is reserved and cannot be manually assigned. Both `GENERAL_ASSEMBLY_DECISION_AUTHORITY` and `GA_IEC_APPROVAL_AUTHORITY` are reserved and cannot be created as custom roles or inherited through position assignments.

Technical setup remains available to Administrator and Super Administrator through the dedicated setup permission; setup does not grant approval or operational Commissioner permissions.

## 6. Tests added

- Explicit GA and Commissioner authority roles are not interchangeable.
- Ordinary Administrator, Super Administrator and Executive status alone do not satisfy constitutional route guards; the protected System Owner platform exception remains separate.
- A platform administrator with a separately derived approved Commissioner role can exercise Commissioner routes.
- The System Owner platform exception is preserved without creating a GA authority assignment or Commissioner appointment.
- Approved linked Commissioner permission derivation and closure-only permission behavior.
- Proposed, unlinked, suspended, removed and closed-Commission cases fail closed.
- Protected IEC permissions are filtered from custom and position-derived roles.
- A persistent/manual `IEC_COMMISSIONER` UserRole row cannot grant authority; only the live approved-roster/member-link derivation can.
- GA role assignment requires the protected custodian path and a source authority reference; revocation is similarly restricted.

## 7. Pending coordination and validation

AI-02 has been asked to confirm:

1. The authoritative governance record/process for identifying GA IEC decision recorder(s), including expiry and withdrawal.
2. Whether a GA-approved but unlinked Commissioner remains appointed with operational access withheld until account linkage, or whether GA approval must reject an unlinked entry.
3. Whether `governance.election-handoffs.view` should be registered as a distinct read-only permission or the existing `governance.assignments.view` contract remains authoritative.

Until those points are confirmed, no actual GA users are assigned. The IEC GA role and its permissions are seeded, but its assignment API is explicitly disabled and access remains fail-closed.

This branch is stacked on AI-02's unmerged Elections branch. It has not been merged to `main`; no production database, migration, deployment or production role assignment has been changed.
