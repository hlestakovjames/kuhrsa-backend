# KUHRSA Administration Authority Matrix

**Owner-approved hierarchy:** System Owner → Super Administrator → Administrator.

This matrix records the current backend implementation and the Project Owner's clarifications. It is an implementation contract, not a replacement for constitutional or General Assembly authority.

## 1. Authority levels

| Level | Identity / role model | Effective authority |
|---|---|---|
| System Owner | Protected `User.isSystemOwner` identity. It is not inferred from `SUPER_ADMINISTRATOR` or `ADMINISTRATOR`. | Highest platform authority. The permissions guard has an explicit System Owner bypass. The identity cannot be assigned, revoked, or modified through ordinary role/user management. Bootstrap currently also attaches the Super Administrator role for compatibility, but the protected System Owner identity remains distinct and takes precedence. |
| Super Administrator | Seeded `SUPER_ADMINISTRATOR` system role. | Broad platform administration below System Owner. Has the dedicated `system.super_administrators.manage` and `system.administrators.manage` permissions, subject to protected constitutional decision boundaries and the explicit IEC setup-only baseline. |
| Administrator | Seeded `ADMINISTRATOR` system role. | Operational administration with a narrower seeded permission allowlist. Does not receive either Super Administrator account-management permission or broad system configuration/security/database/maintenance/settings management permissions. |

System roles are protected from custom-role editing. The System Owner cannot be assigned or removed through ordinary role management.

## 2. Administrative appointment controls

- Maximum of three Super Administrators.
- Super Administrator appointments are indefinite; the role assignment path does not require an end date.
- Administrator appointments require a bounded appointment window.
- The Super Administrator account-management permission is required to appoint/revoke a Super Administrator.
- The Administrator account-management permission is required to appoint/revoke an Administrator.
- Ordinary Administrators do not receive either dedicated account-management permission. Super Administrators receive both.
- Assignment caps are serialized per organization to prevent concurrent requests exceeding the configured limits.

## 3. Election and constitutional authority

Both Super Administrator and Administrator have technical IEC workspace setup permission (`elections.iec.setup`). They are not categorically blocked from election setup or ordinary election administration.

Their base system roles do not grant IEC Commissioner, GA IEC approval, IEC closure, or other protected constitutional election decision permissions. Those permissions are separated from technical setup and must be mapped to the proper approved authority/verified account through the shared identity and permission integration.

The System Owner's explicit protected exception in the permission and IEC authority guards is intentional and must not be collapsed into either administrative role.

The seeded General Assembly appointment-decision role is a narrow permission carrier for `governance.appointments.ga_approve`; assignment to actual authorized GA decision-makers is a separate identity/authorization integration responsibility.

## 4. Confirmed operational appointed offices

The following five positions are confirmed operational KUHRSA positions by Project Owner direction, even where they are not expressly enumerated in the Constitution:

1. Legal Representative — Year 1
2. Legal Representative — Year 2
3. Legal Representative — Year 3
4. Legal Representative — Year 4
5. ICT Manager

Their classification is `NOT_EXPRESSLY_LISTED`, not `UNVERIFIED` and not `GA_ESTABLISHMENT_REQUIRED`. They must remain enabled and active in both migrations and repeatable database seeding.

The appointment workflow remains:

**Executive Board recommendation → General Assembly approval/rejection of the nominee → authorized Administrator formal appointment → oath/declaration evidence → separately authorized assignment activation.**

The GA nominee-approval resolution is retained as the authority reference. Do not require a separate office-creation resolution for these five confirmed positions.

## 5. Cross-team permission mapping

AI-01 owns shared authentication, identity linking and permission assignment integration. AI-02 owns governance/election workflow policy and verified member identity requirements.

AI-01 integration requirements:
- Assign `elections.iec.approval.record` only to the explicitly authorized GA decision-makers.
- Assign `elections.iec.commissioner` only to duly approved Commissioners with verified KUHRSA member-account links.
- Ensure appointment approval, revocation, suspension, account verification and permission assignment remain synchronized.
- Preserve technical setup access for Administrator and Super Administrator without giving either role automatic GA or Commissioner decision authority.
- Preserve the System Owner exception as a separate protected authority.
- Register/resolve any portal permission contract for election governance handoff visibility consistently with the backend route permission (`governance.assignments.view`).

No GA or Commissioner permission should be inferred merely from the user's Administrator or Super Administrator role.

## 6. Implementation safety

- Do not merge another collaborator's branch or bypass the membership-foundation dependency.
- Do not deploy, run production migrations, or alter production data as part of this implementation.
- Validate each latest branch head with its own CI run before declaring it ready.
