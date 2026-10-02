---
name: PostgreSQL timestamp precision
description: Preserve microseconds when using PostgreSQL timestamps as exact write guards.
---

Do not round-trip an exact PostgreSQL timestamp match through JavaScript Date. Retain the database's full-precision text and bind it back as timestamptz; keep the original equality guard.

**Why:** PostgreSQL timestamps retain microseconds, while the default pg Date parser retains only milliseconds. A valid preflight can therefore be followed by a zero-row conditional update even when the stored row has not changed.

**How to apply:** For timestamp-based compare-and-swap checks, select a separate full-precision value and use that as the write parameter. Test with nonzero microsecond tails in isolated real transactions. Do not fix this by changing stored timestamps, weakening guards, or globally replacing date parsers.