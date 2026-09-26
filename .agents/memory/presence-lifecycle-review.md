---
name: Relationship Presence review boundary
description: User approval status and handling rules for manual Relationship Presence lifecycle review work.
---

Relationship Presence v0.2 lifecycle work is manual review only; do not describe it as accepted or frozen. Under the user's explicit authorization for opportunity selection, a delivered opportunity must not mask another eligible due opportunity: prefer undelivered candidates, but retain the delivered candidate as fallback and keep the final deduplication guard so a delivered-only set still returns ALREADY_DELIVERED. Preserve activity, quiet-window, saturation, relationship-isolation, and stable-identity rules. For conflicts beyond that authorization, stop and report rather than fabricating results or changing domain behavior.

**Why:** The lifecycle lab is intended to inspect actual behavior while preserving the existing A–L scenarios and avoiding changes to beta-b or production data. Deduplication is opportunity-scoped; it should prevent repeating one opportunity without suppressing a separate one.

**How to apply:** Keep review controls development-only and in-memory. Before changing lifecycle logic, check whether the requested behavior fits the narrow authorized selection rule; otherwise preserve current behavior and pause for review.