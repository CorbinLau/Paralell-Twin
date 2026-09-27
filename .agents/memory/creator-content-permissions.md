---
name: Creator content permissions
description: Durable distinction between who may view Creator content and whether a Twin may autonomously use it.
---

Keep per-item audience and Twin permission as separate dimensions. Legacy `HUMAN_ONLY` audience meant Creator-only visibility and migrates to `CREATOR_ONLY`; legacy items receive `twin_permission = HUMAN_ONLY` so migration grants no new autonomy.

**Why:** The former audience value conflated Creator-only visibility with a restriction on autonomous selection. Separating the fields supports combinations such as Subscriber audience plus Human-only Twin permission without broadening human access.

**How to apply:** Audience controls the authorized human viewers; Twin permission independently gates autonomous use, subject to publication and audience access. Keep `APP_ELIGIBLE` closed and require a matching authorized relationship for relationship-scoped content. Protected media delivery remains out of scope unless separately approved.