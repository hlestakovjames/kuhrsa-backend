# AI-02 — Membership Cycle Core Implementation

**Status:** Pure calculation core implemented; configuration integration pending AI-01  
**Work package:** WP-2  
**Owner:** KUHRSA-AI-02  
**Branch:** `ai-02/b0-membership-lifecycle-foundation`

## 1. Implemented

Added:
- `src/members/membership-cycle.ts`
- `src/members/membership-cycle.spec.ts`

The exported `getMembershipCycle(asOf, organizationTimeZone)` function:
- accepts an explicit evaluation instant and IANA timezone;
- determines the local calendar year/month using `Intl.DateTimeFormat`;
- returns the membership year label in the existing `YYYY/YYYY` format;
- resolves September 1 local midnight to UTC instants without using the process timezone;
- represents the period as a half-open interval: start inclusive, next September 1 exclusive;
- rejects invalid dates, missing/invalid timezone values and unresolved boundaries.

No additional timezone dependency was added; the implementation uses the Node.js internationalization API already available in the runtime.

## 2. Test coverage

The new unit tests cover:
- September 1 boundary;
- August 31 membership-year assignment;
- exact September 1 rollover;
- Africa/Nairobi UTC+3 boundary conversion;
- adjacent half-open periods sharing the exact boundary;
- invalid evaluation dates;
- missing and invalid IANA timezone identifiers.

## 3. Intentionally not integrated yet

The helper is not wired into AuthService, MembersService or MigrationsService yet. Existing creation paths still use their current date helpers. Integration is blocked until AI-01 confirms the authoritative organization timezone setting contract:
- setting key/field and organization scope;
- IANA validation rules;
- authoritative read service/API;
- bootstrap behavior for existing organizations;
- behavior when configuration is missing or invalid.

AI-02 will not add a duplicate timezone field, hardcode `Africa/Nairobi`, or silently fall back to the server timezone. Once AI-01 confirms the contract, all period creation paths will consume this same helper and a single injected clock/configuration source.

## 4. Boundaries and remaining validation

The cycle core does not:
- activate, renew, expire or otherwise mutate membership periods;
- access the database;
- choose an organization timezone;
- change membership policy or the existing `YYYY/YYYY` label format;
- change existing persisted period dates.

The timezone-boundary conversion uses the platform Intl implementation. CI must validate TypeScript compilation and tests on the repository's supported Node runtime. Additional tests should be added for any timezone transition found to occur at local midnight in an organization timezone selected by an administrator.

## 5. Safety status

- No Prisma schema or migration changes.
- No production data access or modification.
- No Finance or authentication contract changes.
- No PR merge or deployment.
