---
name: Entitlement test isolation
description: Why entitlement tests must not publish shared Development fixtures or infer synthetic provenance from beta ownership.
---

Do not publish an existing shared-Development Creator merely to make a subscription gate testable. Beta/test ownership is not proof that uploaded content contains no real Creator or user material.

**Why:** Source tracing could not establish synthetic provenance for an existing published upload. Publishing its Creator would unlock more than the intended review fixture.

**How to apply:** Use independently generated synthetic media and isolated test records. Connection-local PostgreSQL temporary tables are the repo-supported integration option; never copy live records or let missing temporary relations fall back to public tables.

Keep database integration separate from signed-in browser E2E, and report unavailable reaction E2E explicitly instead of creating a product table for the test.

**Why:** An authorization projection pass does not verify authentication or HTTP streaming, and missing-table failures are not entitlement denial evidence.

**How to apply:** Run the safe isolated database tests separately. Remove database bindings for the full legacy suite when its database cases would otherwise touch shared records.

All new synthetic DB tests must require explicit Development opt-in and use an
independent pool. Fail-closed SQL guards must reject unparsed relation-bearing
forms, including TABLE shorthand/set operations and DELETE USING lists.

**Why:** A final cumulative audit found an opt-in gap in a synthetic transaction
test and a static TABLE shorthand bypass in the relation allowlist. Neither is
made safe by rollback: connecting to the wrong environment or reading a shared
table is already outside the isolation boundary.

**How to apply:** Reuse the common Development guard before creating any test
pool, and add rejection cases for alternate SQL syntax without executing those
queries against a live database.

Use the project's already-configured Node runtime for audit scripts.

**Why:** Running a script in an absent language can automatically provision its
runtime and rewrite `.replit`, even when the script itself only reads files.

**How to apply:** Avoid introducing toolchains for scans and verify configuration
files remain unchanged before the final checkpoint.