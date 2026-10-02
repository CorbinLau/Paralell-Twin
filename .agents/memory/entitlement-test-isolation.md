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