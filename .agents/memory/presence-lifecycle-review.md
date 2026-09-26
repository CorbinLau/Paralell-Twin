---
name: Relationship Presence review boundary
description: User approval status and handling rules for manual Relationship Presence lifecycle review work.
---

Relationship Presence v0.2 is ACCEPTED / FROZEN after all five lifecycle scenarios passed manual review; see `docs/RELATIONSHIP_PRESENCE_V0_2_STATUS.md`. Preserve opportunity-scoped deduplication: prefer undelivered candidates, retain a delivered fallback, and keep the final guard so a delivered-only set returns ALREADY_DELIVERED. Preserve activity, quiet-window, saturation, relationship-isolation, and stable-identity rules. A Twin response trace after HUMAN_APPEARANCE is local rhythm metadata only, never an actual generated or sent reply. Do not change frozen domain behavior, schema, production/beta data, or previously frozen surfaces.

**Why:** Manual review confirmed the v0.2 behavior across the required lifecycle scenarios. The freeze preserves the distinction between human-authored activity, local traces, and automatic Twin responses, along with the existing A–L behavior and data boundaries.

**How to apply:** Keep review controls development-only and in-memory. Preserve the five reviewed scenarios and their tests. Present trace events as trace-only, explicitly state when no reply was generated/sent and no provider call occurred, and do not alter frozen domain behavior.