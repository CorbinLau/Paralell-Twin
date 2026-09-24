# Prototype database

This project uses Replit's managed PostgreSQL database. `schema.sql` is the
development schema source of truth. Apply its SQL in the **development** database
SQL editor when setting up a fresh database; it is safe to apply more than once.
Do not run it during application startup or as a deployment build step. Replit's
Publish flow compares development and production schemas and applies the schema
diff when the app is published.

Emma, Alex, and their Familiar relationship are initialized by
`ensurePrototypeRelationship()` on the first pending-reply read or RED handoff.
This initialization is idempotent and never seeds a pending question.

Creator inbox read/write endpoints are restricted to the development prototype
because this app has no creator authentication. Use test data only until creator
access is protected. New live messages are stored, but the older sample
conversation remains a visual seed rather than migrated data. Sending an answer
explicitly creates one human message and one confirmed memory in a transaction;
drafts alone are never delivered. Canon-conflicting human answers are sent
verbatim but flagged for review and excluded from future Twin context.

The Creator Canon Studio uses `creator_profiles` and `creator_canon_items`.
Its original Emma facts, values and boundaries are seeded only when missing;
repeated initialization never reverts edits or reactivates paused items.
Only active entries are used for Twin generation. Canon editing endpoints
remain development-only until creator access exists.