# Creator Attention V1

Isolated, internal, Creator-only read model. Ready for review; this document does
not accept or freeze the subsystem. No HTTP endpoint, Studio UI, live-chat import,
message sending, scheduling, generation, or database migration is introduced.
Relationship Snapshot V1 is reused unchanged.

## Read contract

`getCreatorAttentionV1ForUser(db: SnapshotDatabase, authenticatedUserId: string,
options?: { relationshipLimit?: number; evidenceLimit?: number;
afterRelationshipId?: string }): Promise<CreatorAttentionV1>`

Authenticated identity must come from a trusted server authentication context
(e.g. `currentUserId`), never request JSON. This function is the sole exported
retrieval entry point; there is no Subscriber mode or Subscriber-safe projection.
All response fields are Creator-private, including Subscriber names and questions.

The exact exported TypeScript definitions are in `lib/creatorAttention.ts`:

- `CreatorAttentionV1`: version `CREATOR_ATTENTION_V1`, audience `creator`,
  creatorId, items, order, page, and per-relationship evidence coverage.
- `CreatorAttentionItemV1`: stable composite id (relationship/kind/existing source
  row id), Snapshot relationship identity/stage, kind, typed reason, summary,
  snapshotCapturedAt, evidence.
- `AttentionReason`: discriminated by kind. `DECISION_REQUIRED` has code
  `PENDING_HUMAN_REPLY` and pending/drafted status; `OPEN_LOOP` has code
  `ACTIVE_OPEN_LOOP` and EvidenceState dueAt; `PERSONAL_MOMENT` has code
  `RECORDED_SUBSCRIBER_MILESTONE` and a Milestone enum value.
- `AttentionEvidence`: existing table and row id, sourceMessageId and sourceType
  as EvidenceState, createdAt, and updatedAt as EvidenceState.
- Each relationship coverage entry carries relationshipId, snapshotCapturedAt,
  bounded-history activity, Presence evidence ids, evidenceTruncated flags for
  decisions/openLoops/continuity/history/presence, and personalMomentEvidence.
  No eligible record gives `unknown/NO_EVIDENCE`, not a claim that no moment exists.

Missing source links and timestamps stay unknown. In particular,
`pending_human_replies` has no source-message link: `NOT_REPRESENTED` is preserved.
Its updatedAt evidence is the draft update timestamp if present, not an invented
row lifecycle timestamp. Continuity evidence's sourceMessageId may be unknown.
Open Loop dueAt is neither a priority nor a schedule.

## Existing sources and authorization

Creator authority comes from `account_links` joined to `creators`. Relationship
enumeration is restricted to that Creator's existing `relationships` primary keys.
Each selected relationship is independently reauthorized through Snapshot V1.
A changed/missing owner fails the whole read closed; no partial page is returned.
Subscriber-only or unlinked accounts fail before relationship/private reads.
A dual-linked account may access only its linked Creator's relationships.

Snapshot's active, unexpired continuity/Open Loop reads, pending/drafted human
replies, bounded history and Presence evidence are reused. Creator authority memory
and Subscriber continuity remain separate in Snapshot. Attention does not serialize
Creator authority memories, raw history, drafts, settings, or membership.
Snapshot still reads membership as part of its existing contract, but Attention
never uses it for selection, ordering or output.

## Conservative Personal Moments

Only active `SHARED_MOMENT` records of source `SUBSCRIBER_MESSAGE`, share class
`RELATIONSHIP_PRIVATE`, finite extraction confidence 0.9–1, with a matching human
Subscriber message reference in bounded Snapshot history, qualify. Content must
exactly match an existing continuity extractor summary:

| Recorded summary | Milestone |
|---|---|
| Subscriber said they got a job. | JOB |
| Subscriber said they got an offer. | OFFER |
| Subscriber said they got a promotion. | PROMOTION |
| Subscriber said they passed an exam or test. | EXAM_OR_TEST |
| Subscriber said they finished a course or degree. | COURSE_OR_DEGREE |

These are recorded extraction evidence, not independently verified life facts or
Creator authority. No additional emotional, intimacy, vulnerability, dependency,
spending or commercial inference is performed. Unknown vocabulary, insufficient
confidence, missing corroboration, Twin/Creator sources and broader shared moments
are omitted. Presence/activity are provenance context only, never moment triggers.

## Bounds, ordering and continuation

Relationship limit defaults to 5, capped at 10; evidence limit defaults to 20,
capped at 50 per Snapshot evidence collection. Limits must be positive integers.
Enumeration uses one-row lookahead with a Creator-scoped, C-collated text primary
key keyset query. The cursor is an exclusive relationship id, not an authorization
credential. Zero-attention relationships still advance traversal.

Every examined relationship emits all qualifying items from its bounded evidence.
The hard upper bound is `3 * relationshipLimit * evidenceLimit` items (maximum
1,500), with no silent global item truncation. Evidence collection truncation is
reported even when filtering produces zero items. Snapshot may omit older evidence;
this is a bounded observation page, not a complete attention backlog.

Ordering is `RELATIONSHIP_ID_ASC_KIND_ASC_EVIDENCE_ID_ASC`, using code-point string
comparison: relationship identity, alphabetical kind, then existing evidence id.
This groups stable identities; it is not urgency, importance, recency, intimacy or
commercial ranking. Due dates, Presence, activity, subscription, purchases, gifts,
spend and emotional signals never alter ordering or selection of relationships.

`page` includes relationshipLimit, evidenceLimit, hasMoreRelationships,
nextRelationshipCursor (last examined id only when more exist; otherwise null),
and consistency `PER_RELATIONSHIP_SNAPSHOT`. Reads use read-only repeatable-read
transactions: one for enumeration, then one per Snapshot. The page does not claim
one atomic cross-relationship view. Concurrent inserts before the cursor require
a fresh traversal. Future item-level continuation may extend this contract; V1
already supports relationship cursor traversal and exposes evidence incompleteness.

## Validation and remaining gaps

Focused deterministic tests use fake database clients and execute the actual
Snapshot loader. They cover Creator isolation, denial of Subscriber access,
per-relationship reauthorization, all three kinds, conservative exclusions,
provenance, bounds, cursor traversal, deterministic order, unknown states, and
independence from commercial/entitlement data.

Verification: 12 Attention tests, 15 Snapshot tests, 12 continuity extraction tests,
and 5 interaction fingerprint regressions pass (44 total). Strict TypeScript on
the new module/tests and their imported source graph passes. No model-backed
acceptance, database connection, production operation or deployment was run.

No acknowledgement/dismissal/resolution persistence, item-level pagination,
priority, urgency, presence suppression or exhaustive older milestone retrieval is
implemented. Existing pending reply and memory lifecycle remains the source of
truth. SQL/authorization are verified deterministically, not against a live DB;
the relationship cursor's text comparison may scan the Creator's relationship set.
No new index or schema change is required for this bounded V1 projection.
