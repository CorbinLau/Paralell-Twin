# Relationship Presence v0.2

**Status: ACCEPTED / FROZEN**

Manual review is complete. All five required lifecycle scenarios passed. This status records the review outcome; it does not authorize changes to Presence behavior, production or beta-b data, database schema, or previously frozen surfaces.

## Manual lifecycle review

1. **Presentation lifecycle — PASS**
   - The due Open Loop was selected and Presence Pulse returned `SEND`.
   - Local delivery was recorded; the recent-activity guard prevented an immediate repeat, and opportunity-scoped deduplication later returned `ALREADY_DELIVERED`.
   - `HUMAN_APPEARANCE` remained an independent human-authored event. A Subscriber response resolved the Open Loop.
   - No automatic Twin reply was generated from `HUMAN_APPEARANCE`. The optional Twin response trace is local relationship-rhythm metadata only.

2. **Nothing worth saying — PASS**
   - No Relationship Memory or Open Loop was seeded, so there was no candidate or stable opportunity ID.
   - Presence returned `NO_SEND / NO_MEANINGFUL_TRIGGER`; no reason to contact the Subscriber was fabricated.

3. **Independent Job Interview opportunity — PASS**
   - The previously delivered Presentation opportunity remained in memory.
   - The separately extracted Job Interview Open Loop retained its own source identity and due timing.
   - Once due, the Interview was selected with its own stable opportunity ID and returned `SEND / DUE_OPEN_LOOP`; the earlier delivery did not mask it.

4. **Quiet Window — PASS**
   - The meaningful due Presentation opportunity remained selected with a stable opportunity ID.
   - The quiet window returned `NO_SEND / QUIET_WINDOW`; after it ended, the same opportunity returned `SEND / DUE_OPEN_LOOP`.

5. **Saturation / leave space — PASS**
   - Three recent local deliveries returned `NO_SEND / SATURATED` while the meaningful opportunity remained active and unresolved.
   - After the rolling saturation window passed, the same stable opportunity returned `SEND / DUE_OPEN_LOOP`.

## Frozen behavior principles

- A meaningful opportunity does not imply immediate sending.
- No opportunity, a quiet-window block, and saturation are distinct outcomes.
- Meaningful opportunities remain available while waiting for a better moment.
- Deduplication is opportunity-scoped, not relationship-wide.
- Human Creator appearances remain distinct from Twin Presence; Subscriber responses may resolve Open Loops.
- Local Twin response traces are metadata only and must not imply an automatic reply.
- Presence is not an engagement-spam mechanism.
- The five lifecycle scenarios and their regression tests remain part of the frozen review evidence.