---
name: Chat event ordering
description: Why persisted conversation turns require deterministic insertion order.
---

Order subscriber and Twin messages by a monotonic insertion sequence, not by timestamp with a UUID tie-breaker.

**Why:** PostgreSQL's `now()` is transaction-stable. Two messages inserted inside one transaction receive the same timestamp, so sorting equal timestamps by random UUID can display the Twin's answer before the subscriber's question and feed reversed turns into future generation.

**How to apply:** Whenever adding conversation reads, replay, or a new message type, retain a deterministic turn order across page reloads and server restarts. Timestamps are for display, not the authoritative order of turns.