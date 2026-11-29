# T9: Admin: mountains and invites
**Wave 3 · Depends on: T2, T6**

## Scope
- `/admin`, visible only with `has_app_access('ski','admin')`
- Mountains: list them, add one (name, slug, coordinates, elevations, URLs, adapter), and toggle `active`
- Members: list them, invite by email with a role, revoke a membership
- A "Test scrape" button that calls `ingest?mountain=<slug>&dry=1` and shows the parsed result

## Acceptance
- [ ] A member who isn't an admin gets a 404 or redirect, and the RLS write policies refuse the change anyway
