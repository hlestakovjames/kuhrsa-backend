# AI-02 D-04 — Imported Members Without Email or User Accounts

**Status:** Project Owner decision requested; recommendation only  
**Owner:** AI-02 — Membership Management  
**Branch:** `ai-02/b0-membership-lifecycle-foundation`

## 1. Decision question

Should an imported member without an email address or linked User account remain a valid membership register record, receive a pending membership period, and be eligible for a later secure account-linking process?

## 2. Source-verified current behavior

- Migration import creates a Member and pending MembershipPeriod in a transaction.
- A User account, MEMBER role assignment and account activation token are created only when the imported row has an email address.
- Imported members without email may therefore have `userId = null` and no activation token, while retaining their Member and MembershipPeriod records.
- The migration audit confirms that imported Member and MembershipPeriod statuses are PENDING.
- `MembersService.linkAccount()` is restricted to `MIGRATION_IMPORT` and `MIGRATION_MANUAL` records with no linked user. It currently creates a new INACTIVE User, assigns MEMBER role, links the User to the Member and issues an account-activation token.
- The current endpoint rejects an email already in use. It does not support linking an existing KUHRSA account.
- The current manual account activation flow is distinct from email verification. D-02 approved email verification after password creation for manual-entry members; the authoritative shared verification contract remains dependent on AI-01.
- D-03 approved that Member and MembershipPeriod must become ACTIVE together only after all applicable checks and Finance's finalized activation authorization. A future period cannot be activated before `startsAt`.

## 3. AI-02 recommendation

**Yes.** An imported member without an email address or account should remain a valid imported membership record and receive the normal PENDING membership period. The absence of an account must not erase the imported member record or force administrators to invent an email address.

However, the record must not gain authenticated member access or active membership merely because it was imported.

Recommended handling:

1. Import the member with `userId = null`, Member status PENDING, activation status PENDING, and a PENDING MembershipPeriod.
2. Preserve the imported identity and academic details, import provenance, and audit trail.
3. Allow a later account-linking request after the member's identity is verified against authoritative institutional/membership records.
4. If the member has no KUHRSA account, create an INACTIVE User using a verified, unique email address, assign the ordinary MEMBER role, and issue the approved one-time account activation flow.
5. If the member already has a KUHRSA account, provide a separately secured linking flow. Do not reject a legitimate existing account merely because its email is already in use; verify ownership and prevent linking an account already attached to another member.
6. Complete account activation and required email verification before granting member account access.
7. Keep Member and MembershipPeriod pending until the D-03 finalization gates, including Finance authorization, are satisfied.
8. Log account-linking actor, identity-verification method/reference, previous and new linkage state, and outcome. Never log passwords, activation tokens or verification secrets.

## 4. Security and integrity requirements

- No placeholder or fabricated email address.
- No shared accounts or administrator-known permanent passwords.
- No account linking based solely on a matching name or unverified email.
- Verify member identity and account ownership before linking.
- Enforce one-to-one member/account linkage and prevent an account from being linked to multiple members.
- Make linking idempotent and protect against concurrent linking attempts.
- Preserve source/import provenance and do not overwrite verified identity data without an auditable correction process.
- Account linking does not activate membership, waive fees, prove settlement, or bypass D-03.
- Members without accounts remain inaccessible through authenticated member portals until the secure linking and activation process is complete.

## 5. Explicit Project Owner decision requested

Approve or amend:

**D-04 proposal:** Imported members without email addresses or linked User accounts remain valid member-register records and receive a PENDING membership period. They may later create or securely link an account after identity verification. Until then, they have no authenticated member access and their Member and MembershipPeriod remain pending. Account linking does not bypass account activation, email verification, Finance settlement or the D-03 activation protocol.

## 6. Implementation dependencies

- AI-01: confirm shared account/email verification state, identity/account-linking security conventions, and audit requirements.
- AI-03: Finance settlement and activation authorization remains mandatory under D-03.
- Project Owner: approve D-04 and the later-linking rule.
- AI-02: after approval, implement/strengthen account linking, existing-account linking where authorized, transactional uniqueness/idempotency, audit and tests.

No runtime code, schema, API or data changes are made by this proposal.
