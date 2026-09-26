---
name: Relationship Presence review boundary
description: User approval status and handling rules for manual Relationship Presence lifecycle review work.
---

Relationship Presence v0.2 lifecycle work is manual review only; do not describe it as accepted or frozen. Do not change established Presence evaluation or deduplication behavior as a side effect of building its review UI. If a required scenario conflicts with actual domain results, stop and report the precise mismatch rather than fabricating an outcome or changing the domain without explicit authorization.

**Why:** The lifecycle lab is intended to inspect current behavior while preserving the existing A–L scenarios and avoiding changes to beta-b or production data.

**How to apply:** Before implementing scenario-specific runner behavior, compare it with the existing Presence and continuity logic. If expected and actual decisions differ, preserve the current behavior and pause the UI work for review.