# AI-02 Secretariat letter and notice draft workflow

## Scope
This slice adds private, organization-scoped draft records for official letters and Secretariat notices. It supports creation, editing while in DRAFT or RETURNED, listing, activity history and a controlled hand-off status.

## Lifecycle
- DRAFT: editable working copy.
- READY_FOR_REVIEW: submitted for an external/manual review step; this status does not approve the content.
- RETURNED: returned to the authoring workflow and editable.
- ARCHIVED: retained as an archived draft and not editable.

No APPROVED, SIGNED, ISSUED, PUBLISHED or DISPATCHED state is present. There is no signatory mapping, approval chain, publication action, email/SMS delivery, document rendering, file attachment or dispatch integration.

## API
- `GET/POST /secretariat/letter-drafts`
- `PATCH /secretariat/letter-drafts/:id`
- `POST /secretariat/letter-drafts/:id/status`
- `GET/POST /secretariat/notice-drafts`
- `PATCH /secretariat/notice-drafts/:id`
- `POST /secretariat/notice-drafts/:id/status`

Read routes require `secretariat.drafts.read`; mutations require `secretariat.drafts.manage`. Organization and actor identifiers come from the authenticated principal, never the request body. AI-01 must review/register these permission identifiers; this branch creates no role grants.

## Audit and persistence
All create/edit/status actions append a draft activity and AuditLog entry transactionally. The additive migration creates letter, notice and shared activity tables with organization-scoped unique references. It has not been applied to any environment.

## Dependencies and future work
- AI-01 owns shared permission governance and the actual review/approval authority model.
- AI-03 owns notification delivery and file storage integrations.
- Project Owner must approve signatory roles, delegation, approval thresholds, retention and publication rules before any issuance or publication behavior is implemented.
- Intended notice audience is descriptive metadata only; it does not trigger recipient resolution or delivery.
