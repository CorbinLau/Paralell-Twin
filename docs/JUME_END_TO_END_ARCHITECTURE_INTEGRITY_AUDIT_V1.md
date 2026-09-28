# JUME End-to-End Architecture Integrity Audit v1

**Date:** 2026-09-28

**Branch:** `codex/jume-integrity-audit-v1`

**Starting commit:** `5410e049e25eb800226906012eefdb8c08a4ada5`

**Scope:** repository evidence, deterministic local verification, and one narrowly eligible remediation. No production data, publish, deploy, merge, or subsystem freeze was performed.

**F-01 decision addendum:** Human approval on 2026-09-28 established that mock Subscription and mock Gift commercial writes are Development-only and must fail closed outside `NODE_ENV=development` until verified real-payment infrastructure exists.

**F-02 decision addendum:** Human approval on 2026-09-28 established the current-turn rule: an explicit Creator Send accepted by the server wins the Human reply boundary. Pending Human Reply now participates in the existing per-relationship serialization discipline. The separately approved adaptive Human Takeover direction is recorded under F-08 only and was not implemented.

**F-03 decision addendum:** Human approval on 2026-09-28 established: **“Only durable events become Relationship Truth.”** RED/handoff persistence now receives one safe request-ID-preserving recovery attempt; persistent failure returns a non-success response without fabricated exchange data.

**F-05 decision addendum:** Human approval on 2026-09-28 established: **“Access revocation first, physical deletion second.”** and **“Creator Delete is monotonic.”** A nullable `deletion_requested_at` is the approved durable deletion intent and cleanup-pending record; ordinary PATCH cannot reactivate marked content.

**F-07 decision addendum:** Human approval on 2026-09-28 established: **“Same Subscriber + same Gift idempotency key → at most one durable Gift effect.”** New Development Gift intents use a client-generated UUID, while matching retries recover the committed result and conflicting reuse fails without commercial mutation.

## 1. Executive summary

The repository implements most of the persistent Creator/Subscriber relationship path: Clerk identity resolution, account-to-actor links, Creator profile and content management, Subscriber relationships, conversation authorization, Twin generation and authority gates, relationship-private continuity, Open Loops, protected-media authorization, human-authored messages, Creator dashboards, and relationship continuation.

The audit found no P0 issue. It records **2 P1, 6 P2, and 2 P3 findings**. One P2 code/schema contract mismatch was automatically remediated: an uploaded protected image can no longer be relabelled as `VIDEO` while its protected-media record and stored bytes remain image-only. The remediation is covered by a deterministic unit test.

The most important HUMAN_GATE boundaries are:

- ordinary authenticated production routes can create mock `ACTIVE` subscriptions and mock Gift spend without payment verification;
- the pending-human-reply send path does not use the relationship advisory lock used by Subscriber chat and direct Creator messages;
- a RED/handoff persistence failure returns HTTP 200 and the Subscriber UI presents an unsaved local exchange;
- the accepted Presence engines and persistence primitives have no production evaluator/scheduler caller in the repository; proactive evaluation and delivery are currently invoked only from development simulation code;
- protected-media deletion cannot atomically coordinate object storage and PostgreSQL;
- Gift creation has no request idempotency contract;
- “Human takeover” has human-authored message paths but no durable takeover state consumed by the chat route.

The development MVP security gate remains **CLOSED only for its documented authorization/isolation scope**. This audit does not certify production security or deployment readiness.

After the original audit, the F-01 HUMAN_GATE decision was approved and implemented as the narrow server-side environment boundary recorded below. Development mock behavior is preserved; non-Development requests now stop before authentication, request parsing, or database access. No payment integration or monetization redesign was introduced.

F-02 was subsequently approved and implemented without changing the Conversation Surface: Pending Human Reply waits on the same relationship advisory-lock key used by Subscriber/Twin turns, then revalidates and commits. An in-flight Twin finishes before the Human Send is accepted; if the Human holds the relationship turn first, the existing Subscriber/Twin try-lock conflict prevents later stale persistence. No takeover state, timeout, adaptive inference, new response status, or client retry contract was added.

F-03 was subsequently approved and implemented using the existing optimistic-error behavior rather than a new visible surface. The RED persistence transaction is retried once with the same request ID and already-generated reply. Persistent failure returns HTTP 503 with a retryable durability code and no `reply` or `messages`; the client removes the uncommitted optimistic bubble, restores the Subscriber text to the draft, and retains the request ID for a later safe retry. The legacy local false-success Creator reply was removed.

F-05 was subsequently approved and implemented with the single authorized schema field. Creator-owned DELETE locks the item and commits `deletion_requested_at` plus `publication_state='DRAFT'` before object storage is touched. Storage or final database failure leaves the item durably unavailable and retryable with its protected metadata and key intact. Successful cleanup deletes the parent row and uses the existing cascade. No cancellation, worker, outbox, queue, sweeper, or background reconciliation was added.

F-07 was subsequently approved and implemented with the single authorized nullable `gift_events.idempotency_key` field and Subscriber-scoped partial unique index. The client retains one UUID while a Gift outcome is uncertain. The transaction's unique Gift insert is the concurrency authority: only its winner records `GIFT_SENT`; matching replays return the stored Gift result and conflicting intent returns 409. F-01 remains the first route boundary, and no payment provider, payment-intent abstraction, outbox, queue, or worker was added.

## 2. Scope and methodology

Evidence read before changes:

- `AGENTS.md`
- `docs/FREEZE_REGISTRY.md`
- `docs/ARCHITECTURE_PRINCIPLES.md`
- `docs/ENGINEERING_PROTOCOL.md`
- `docs/ARCHITECTURE.md`
- `docs/PRIVATE_BETA_GATE_EVIDENCE.md`
- `docs/RELATIONSHIP_PRESENCE_V0_2_STATUS.md`
- `docs/RELATIONSHIP_ECONOMY_V0_1_STATUS.md`
- `docs/JUME_PRODUCTION_CONVERSATION_MIGRATION_GAP_AUDIT_V0_1.md`
- `docs/JUME_PRODUCTION_CONVERSATION_MIGRATION_SLICE_1_STATUS.md`
- `docs/JUME_PRODUCTION_CONVERSATION_MIGRATION_SLICE_2_STATUS.md`
- `docs/JUME_PRODUCTION_CONVERSATION_SLICE_2_CLUSTER_FEASIBILITY_AUDIT_V0_1.md`
- `db/README.md` and `db/schema.sql`
- relevant `.agents/memory` records referenced by the governance documents

Method:

1. Followed the lifecycle from UI pages through APIs, actor resolution, ownership/relationship checks, entitlement decisions, persistence, generation/orchestration, reads, and presentation.
2. Traced identifiers and compared every client-supplied identifier with the server-side query that authorizes it.
3. Searched all `app/api/dev` routes and `app/dev` pages for production guards.
4. Traced call sites for Presence evaluation/delivery, Open Loop resolution, Human Appearance, pending-human replies, and LLM provider selection.
5. Compared application assumptions with schema constraints and transaction boundaries.
6. Inspected test side effects before execution. Database-backed tests were run with `DATABASE_URL` explicitly unset and therefore skipped rather than risking unknown data.
7. Applied only the one change satisfying every automatic-remediation rule.

No live production records, authenticated browser session, external provider call, object-storage mutation, database migration, or database fixture was used.

## 3. Actual implementation lifecycle map

| Lifecycle stage | Status | Repository path and actual behavior |
|---|---|---|
| Creator identity/auth | **IMPLEMENTED** | Clerk `auth()` resolves a user; `account_links.auth_user_id` maps to exactly one Creator or Subscriber role. `requireCreator`/`requireCreatorForUser` derive the Creator from the authenticated account rather than client input (`lib/actor.ts`). |
| Creator application/profile | **IMPLEMENTED** | Authenticated applications are owner-scoped by `auth_user_id`; Creator profile reads/writes use the derived Creator ID (`app/api/creator-platform/applications`, `profile`). |
| Creator content | **IMPLEMENTED** | Creator-owned content CRUD, audience, Twin permission, relationship targeting, private image upload, and protected original metadata exist (`app/api/creator-platform/content`, `content/upload`). |
| Subscription/entitlement | **FIXTURE / DEVELOPMENT COMMERCIAL SEMANTICS EXPOSED THROUGH ORDINARY ROUTE** | `POST /api/creator-platform/subscribe` writes `ACTIVE` entitlement and explicitly reports `noRealPayment`/`MOCK_DEVELOPMENT`. No payment provider or production guard exists. Entitlement reads themselves are server-side and Creator × Subscriber scoped. |
| Subscriber identity/auth | **IMPLEMENTED** | Persisted Subscribers resolve through `account_links`. A synthetic development Subscriber exists only in `NODE_ENV=development`; production unlinked users resolve to no Subscriber (`lib/actor.ts`). |
| Creator × Subscriber relationship | **IMPLEMENTED** | Unique `(creator_id, subscriber_id)` relationships are created server-side from authenticated Subscriber plus published Creator slug; client IDs do not select another Subscriber (`relationship`, `subscribe` routes; schema constraint). |
| Conversation | **IMPLEMENTED** | `/api/chat` and `/api/chat/messages` resolve one authorized relationship from authenticated user plus Creator slug. Per-relationship advisory lock and request ID idempotency protect normal turns. |
| Twin generation | **IMPLEMENTED WITH INTENTIONAL LOCAL FALLBACK** | OpenAI Responses is used when `OPENAI_API_KEY` exists. Missing/provider-failed generation falls through the same authority/post-generation gates to deterministic social/local responses (`lib/conversationTurn.ts`, `lib/llm/*`, `replit.md`). |
| Relationship Brain/authority | **IMPLEMENTED** | RED/YELLOW/GREEN classification precedes provider generation; RED defers to a human; post-generation gates and active Creator Canon constrain output (`lib/relationshipBrain.ts`, `lib/relationshipPipeline.ts`). |
| Relationship Memory | **IMPLEMENTED** | Human-confirmed memories are relationship-scoped and require Creator/human provenance plus clear review status before sentiment authority. Continuity summaries are relationship-private and conservatively extracted (`lib/conversation.ts`, `lib/relationshipContinuityStore.ts`). |
| Open Loops | **IMPLEMENTED** | Open Loops are persisted per relationship with stable source identity, due/expiry state, active-key uniqueness, and event-specific resolution after a Subscriber response (`relationship_continuity_memories`, `lib/presenceEvaluation.ts`, `lib/conversation.ts`). |
| Presence | **PARTIALLY IMPLEMENTED** | Pulse, orchestrator, permissions, deduplication, history, and persistence exist. Creator settings/media management is production-routed. Repository call-site evidence shows proactive evaluation/delivery only in `lib/devPresenceSimulation.ts` and development lifecycle/lab paths; no production scheduler/worker/API caller was found. |
| Protected Media | **IMPLEMENTED / NOT FROZEN** | Private object keys, signature/size validation, current-request authorization, no-store delivery, audience/entitlement checks, Creator ownership, and separate Twin permission exist. Canonical freeze evidence remains incomplete. |
| Human Appearance | **PARTIALLY IMPLEMENTED** | Human messages persist as `creator/human`; after a prior delivered Twin Presence, a separate relationship event may be recorded. It is not a message type or entitlement. Because production Presence delivery is not wired, the complete production lifecycle is not present. |
| Human Takeover | **PARTIALLY IMPLEMENTED** | Creator direct messages and pending-human replies persist human provenance and memory. The Creator UI labels the surface “Human takeover,” but no durable takeover state is stored or checked by `/api/chat`. Pending sends are not serialized with normal chat. |
| Creator dashboard | **IMPLEMENTED** | Creator-scoped commercial dashboard, relationship console, pending replies, rhythm/while-away summaries, canon, personas, calibration, content, Treat, Gifts, and Presence settings have repository paths. Some commercial values are explicitly mock. |
| Same-relationship continuation | **IMPLEMENTED, WITH GAPS ABOVE** | Messages, human-confirmed memory, continuity, Open Loops, relationship stage, source provenance, and request IDs persist by `relationship_id`; chat history reads use `message_order`. Presence production invocation and durable takeover remain incomplete. |

## 4. Trust-boundary map

```text
Clerk session
  -> auth user ID
  -> account_links (one role only)
     -> creator_id -> Creator-owned APIs -> Creator-scoped rows
     -> subscriber_id
        -> (subscriber_id + Creator slug)
        -> relationships unique Creator × Subscriber
        -> relationship_id
           -> conversation / memory / Open Loops / rhythm

Public Creator slug
  -> published Creator lookup
  -> optional authenticated Subscriber derived server-side
  -> current subscription + current relationship
  -> projected content with protected references omitted when locked

Opaque /api/media/:mediaId
  -> protected-media + content composite Creator join
  -> current authenticated actor
  -> current exact subscription or relationship
  -> server decision on every request
  -> private object stream, private/no-store response

Conversation input
  -> authenticated relationship resolution
  -> per-relationship advisory lock
  -> Brain/Canon/Sentiment/Memory context
  -> provider or bounded local fallback
  -> post-generation authority gate
  -> atomic Subscriber + Twin + continuity persistence
```

Confirmed isolation controls:

- Creator routes derive `creatorId` from the authenticated account and add `creator_id` to mutable resource queries.
- Subscriber chat never trusts a client `subscriberId` or `relationshipId`; it derives the relationship from authenticated account plus slug.
- protected-media access recalculates entitlement on each request and returns indistinguishable 404 denial responses without storage keys.
- specific-relationship content verifies that the relationship belongs to the current Creator on write and to the current Subscriber on read.
- relationship memory, continuity, pending replies, messages, rhythm, and Creator dashboard queries scope by relationship or Creator ownership.

Boundary exceptions/risks are findings F-01 through F-10 below. No cross-Creator or cross-Subscriber authorization bypass was confirmed.

## 5. Identifier-flow map

| Identifier | Origin | Enforcement and flow |
|---|---|---|
| `auth_user_id` | Clerk server session | Looked up in `account_links`; never accepted from the browser for actor selection. Development review substitution is signed/operator-bound and returns null outside development. |
| `creatorId` | `account_links`, published slug lookup, or relationship row | Creator mutation APIs use the authenticated derived ID. Public routes resolve slug to a published Creator. |
| `subscriberId` | `account_links` (or development-only synthetic identity) | Subscription, relationship, Gift, and media queries use the derived Subscriber ID. No production route accepts it as actor authority. |
| `relationshipId` | Unique Creator × Subscriber row | Subscriber chat derives it. Creator relationship APIs accept a path ID but join it to authenticated `creator_id`. Pending replies join through Creator-owned relationships. |
| `messageId` | Server UUID | Links replies, memories, pending replies, Human Appearance, continuity source, and Presence history. `message_order` is the authoritative per-table presentation order. |
| `requestId` | Client UUID for chat/direct Creator sends; stable hash for Presence | Unique `(relationship_id, request_id)` prevents duplicate normal chat/direct message inserts. Gift POST lacks an equivalent identifier (F-07). |
| conversation/thread identity | `relationship_id` | No separate thread table; one relationship is the conversation scope used by messages, memory, continuity, locks, and reads. |
| `contentItemId` | Server UUID | Protected media uses composite `(content_item_id, creator_id)` foreign key to prevent ownership mismatch. |
| `mediaId` | Server UUID | Protected originals resolve through `/api/media/:mediaId`; Presence media asset IDs are a separate metadata system and do not themselves grant protected-media access. |
| Presence opportunity identity | Continuity memory `id` | Stable request ID is SHA-256-derived from `(relationshipId, opportunityId)`; history lookup and delivery uniqueness are relationship-scoped. |
| Open Loop identity | `relationship_continuity_memories.id` | Active uniqueness is `(relationship_id, memory_type, normalized_key)`; resolution checks both loop ID and relationship ID. |

## 6. Findings table

| ID | Severity | Confidence | Change class | Lifecycle stage | Frozen boundary | Finding |
|---|---|---|---|---|---|---|
| F-01 | **P1** | **CONFIRMED** | **HUMAN_GATE APPROVED / REMEDIATED** | Subscription, entitlement, protected media, dashboard | Relationship Economy v0.1 | The original ordinary-route exposure was confirmed. Human approval made mock writes Development-only; both routes now fail closed before mutation outside Development. |
| F-02 | **P1** | **CONFIRMED** | **HUMAN_GATE APPROVED / REMEDIATED** | Human reply, conversation | Relationship Presence / conversation behavior | The original pending-reply lock bypass was confirmed. Pending Human Reply now waits on the existing relationship turn lock and cannot be crossed by stale Twin persistence after acceptance. |
| F-03 | **P2** | **CONFIRMED** | **HUMAN_GATE APPROVED / REMEDIATED** | Conversation, API/UI failure semantics | Conversation Surface v0.3.1 / Slice 1 | The original false-success path was confirmed. Persistent RED persistence failure now returns 503 without fabricated exchange data after one idempotent recovery attempt. |
| F-04 | **P2** | **CONFIRMED** | **AUTO_FIX_ELIGIBLE** | Protected Media/content | Protected Media is not frozen | A protected image could be relabelled as video, drifting from schema/storage truth. Fixed in this mission. |
| F-05 | **P2** | **CONFIRMED** | **HUMAN_GATE APPROVED / REMEDIATED** | Protected Media deletion | Protected Media is not frozen | The original object-first partial-failure window was confirmed. Durable deletion intent and access revocation now commit before idempotent physical cleanup. |
| F-06 | **P2** | **CONFIRMED** | **HUMAN_GATE** | Presence, Open Loops, continuation | Relationship Presence v0.2 | No production caller evaluates/delivers proactive Presence; only development simulation invokes the full path. |
| F-07 | **P2** | **CONFIRMED** | **HUMAN_GATE APPROVED / REMEDIATED** | Gifts, dashboard | Relationship Economy v0.1 | The original retry duplication was confirmed. Subscriber-scoped Gift keys now recover matching commits, reject conflicting reuse, and serialize concurrent requests to one durable Gift/commercial effect. |
| F-08 | **P2** | **MEDIUM** | **HUMAN_GATE** | Human Takeover | Product/relationship semantics | Human-authored messages exist, but no durable takeover state is stored or honored by chat. Intended duration/semantics are not established. |
| F-09 | **P3** | **HIGH** | **HUMAN_GATE** | LLM/fallback operations | Provider/conversation behavior | Local fallback is intentional, but production policy/telemetry is not durable; provider failure can silently change generation source. |
| F-10 | **P3** | **HIGH** | **HUMAN_GATE** | Commercial analytics | Relationship Economy v0.1/schema | GET analytics deduplication uses check-then-insert without a uniqueness constraint, so concurrent views can duplicate events. |

## 7. Detailed evidence for every P0/P1/P2 finding

### P0

No P0 finding was established. In particular, the audit did not confirm a cross-tenant read/write bypass, direct protected-media URL bypass, or production development-identity authorization path.

### F-01 — mock commercial state is reachable in an ordinary production route (P1)

**Evidence:** `app/api/creator-platform/subscribe/route.ts` authenticates and derives the Subscriber, then writes or reactivates `relationship_subscriptions.status='ACTIVE'`. It returns `noRealPayment: true` and records `eventMode: "MOCK_DEVELOPMENT"`, but has no `NODE_ENV` or verified-payment condition. `app/api/creator-platform/gift/route.ts` similarly writes Gift value after entitlement and returns `noRealPayment: true` without a production guard. Protected media trusts `ACTIVE` entitlement, and dashboard totals consume these rows.

**Reasoning/reproduction path:** deploy the same route in production, authenticate as a linked Subscriber, call `POST /api/creator-platform/subscribe`, and the database grants an active relationship entitlement without a payment-provider result. A subsequent protected-media request observes active entitlement. The Gift route can then record monetary-looking dashboard value with no payment.

**Smallest safe remediation:** requires a human decision about deployment mode and payment architecture. Options such as failing closed outside development, separating mock from paid state, or requiring a verified provider event all alter frozen monetization semantics and cannot be selected automatically.

**Human decision and implemented remediation (2026-09-28):** mock Subscription and mock Gift writes were explicitly designated Development-only. `POST /api/creator-platform/subscribe` and `POST /api/creator-platform/gift` now call the same strict `NODE_ENV === "development"` predicate as their first operation. Outside Development they return 403 with operation-specific `*_DEVELOPMENT_ONLY` codes and `Cache-Control: no-store`; they do not authenticate, parse the request, connect to PostgreSQL, or mutate relationship, entitlement, promotion, Gift, or commercial-event state. Development continues into the pre-existing route logic unchanged. No payment-provider abstraction, schema change, pricing change, entitlement reinterpretation, Gift reinterpretation, or Protected Media change was introduced.

### F-02 — pending human reply can race a Twin turn (P1)

**Evidence:** `/api/chat` holds the PostgreSQL relationship advisory lock across context read, provider generation, and persistence (`acquireChatTurn`). Direct Creator conversation sends use the same lock. `sendPendingHumanReply` locks only the pending row with `FOR UPDATE`; its route does not acquire the relationship advisory lock.

**Reasoning/reproduction path:** a Subscriber turn acquires the relationship lock and begins generation from current history. While the provider call is in flight, a Creator sends the pending reply. That transaction can insert a `creator/human` message. The original Subscriber turn can then persist a `creator/twin` reply generated without the human message, placing Twin output after an apparent human takeover.

**Smallest safe remediation:** serialize pending sends on the same relationship lock and define the 409/retry UX, then add a deterministic concurrent database regression. Because the behavior intersects accepted relationship/presence and conversation semantics, it is HUMAN_GATE.

**Human decision and implemented remediation (2026-09-28):** “Human wins the current relationship turn” applies only to an explicit Creator Send accepted by the server; opening, reading, typing, drafting, or online presence is not intervention. `sendPendingHumanReply` first resolves the Creator-owned relationship, then waits on the existing PostgreSQL advisory-lock key before beginning its transaction and taking the pending-row lock. It revalidates ownership and availability under the lease before writing the `creator/human` message, human-confirmed memory, Human Appearance evidence when applicable, and resolved pending state. If a Twin turn already holds the lock, its persistence completes before the Human Send is accepted and the Human message is ordered after it. If the Human send holds the turn first, the existing Subscriber/Twin try-lock behavior rejects the competing turn before generation/persistence. No stale Twin reply can cross an accepted Human boundary. Direct Creator send, normal Subscriber/Twin conflict behavior, request IDs, tenant scoping, response bodies, and response statuses were not changed.

### F-03 — failed RED persistence is presented as local success (P2)

**Evidence before fix:** in the RED branch, `app/api/chat/route.ts` caught generation/persistence failure and returned HTTP 200 with `reply` plus `handoffSaved:false`. `app/chat/[slug]/page.tsx` retained the optimistic Subscriber message and appended the returned Creator reply locally while clearing retry state. Neither row was guaranteed to exist in PostgreSQL; refresh lost the apparent exchange.

**Reasoning/reproduction path:** cause `persistChatExchange` to fail after the RED question is classified. The server returns a success status, the UI renders both sides, and the Creator pending queue does not contain the question.

**Smallest safe remediation:** either return a failure status and roll back optimistic UI, or explicitly represent an unsaved/retryable local state. This changes the frozen production conversation surface and failure UX, so it requires human acceptance.

**Human decision and implemented remediation (2026-09-28):** only durable events become Relationship Truth. `persistChatExchange` already writes the Subscriber message, Pending Human Reply when RED, Twin boundary response, relationship continuity, and Open Loop effects within one PostgreSQL transaction. Failure before a confirmed commit rolls the transaction back; an ambiguous commit is recoverable through the existing unique `(relationship_id, request_id)` Subscriber row and linked reply lookup. The RED route now reuses the already-generated response and the same request ID for exactly one automatic persistence retry. If recovery succeeds, the normal committed exchange response is unchanged. If both attempts fail, the route returns HTTP 503 with `CHAT_PERSISTENCE_FAILED`, `retryable:true`, and the request ID, but no `reply`, `messages`, handoff-success flag, memory, or continuity claim. The client no longer recognizes the legacy `handoffSaved:false` success shape. Its existing non-success path removes the uncommitted optimistic bubble, restores the submitted text to the draft, retains the request ID, and shows the existing inline error. No new visible Conversation Surface, schema, event-state architecture, provider regeneration, or general offline queue was added.

### F-04 — protected-image media-type contract drift (P2, remediated)

**Evidence before fix:** `creator_protected_media.media_type` is constrained to `PHOTO`, upload validation accepts image MIME/signatures, and media delivery accepts only image MIME. The content PATCH route nevertheless accepted `mediaType="VIDEO"` while retaining the protected media ID and image object.

**Reasoning/reproduction path:** upload a protected image, then submit the normal full content PATCH payload with the unchanged `/api/media/:id` reference and `mediaType="VIDEO"`. The content row became `VIDEO` while its protected record and bytes remained a photo.

**Remediation:** `isProtectedMediaContentTypeCompatible` now requires `PHOTO` whenever a protected media ID is attached; the PATCH route returns 400 otherwise. A pure deterministic test covers protected-photo success, protected-video denial, and legacy unprotected video allowance.

### F-05 — protected-media deletion has an unavoidable partial-failure window (P2)

**Evidence before fix:** `DELETE /api/creator-platform/content/[id]` deleted the private object first. Only after object deletion succeeded did it delete `creator_content_items`, which cascades protected metadata. PostgreSQL and Replit object storage do not share a transaction.

**Reasoning/reproduction path:** storage deletion succeeds, then the database deletion fails or the process terminates. The content/protected-media rows remain, but delivery points to a missing object and returns a storage failure.

**Smallest safe remediation:** define a deletion lifecycle such as a DB tombstone/outbox with retry and reconciliation, or an explicit compensating policy. Reversing the order merely trades a broken row for an orphaned private object. The repository does not establish the intended recovery policy, so no automatic change was made.

**Human decision and implemented remediation (2026-09-28):** “Access revocation first, physical deletion second” and “Creator Delete is monotonic.” Migration `007_creator_content_monotonic_delete.sql` adds only nullable `creator_content_items.deletion_requested_at`. An authorized DELETE transaction locks the Creator-owned content row, preserves an existing deletion timestamp with `COALESCE`, records deletion intent, forces `publication_state='DRAFT'`, and commits before storage deletion. A transaction failure never touches storage. Storage uses the existing `ignoreNotFound:true`; failure returns retryable 503 while the revoked row, protected metadata, and storage key remain. After storage success, parent deletion uses the existing cascade. If final database cleanup fails, the row remains revoked and repeat DELETE can safely resume even when the object is already absent. Ordinary PATCH rejects a marked row and its final update predicate also requires `deletion_requested_at IS NULL`, closing the concurrent PATCH race. Subscriber delivery checks the marker before audience/entitlement authorization, public profile projection excludes marked content, and Twin use is denied regardless of permission. Creator-owner direct access remains unchanged. Concurrent pending deletes converge safely; after full row deletion, a later retry still returns 404 because no deletion-result tombstone was authorized. No cancellation, worker, outbox, queue, sweeper, or background reconciliation was added.

### F-06 — proactive Presence is not production-integrated (P2)

**Evidence:** repository-wide call-site search found `evaluatePresencePulse`, `orchestratePresence`, `getDeliveredPresenceOpportunityIds`, and `persistPresenceEvaluation` used for delivery in `lib/devPresenceSimulation.ts` and development lifecycle/lab code. Production routes expose Creator Presence settings and media configuration but no scheduler, worker, cron, queue consumer, or production evaluation endpoint calls the delivery pipeline.

**Impact:** Open Loops and accepted Presence policies can be created and tested, but repository code does not autonomously evaluate and deliver them in production. Human Appearance’s full Presence-followed-by-human lifecycle is therefore not end-to-end production-complete.

**Smallest safe remediation:** design a production invocation boundary with authenticated/service authority, relationship locking, retry/idempotency, state revalidation immediately before send, and operational observability. This is a required production integration across a frozen subsystem and must preserve the accepted v0.2 behavior; it is HUMAN_GATE.

### F-07 — Gift retry is not idempotent (P2)

**Evidence:** `POST /api/creator-platform/gift` generates fresh UUIDs for `gift_events` and `creator_commercial_events` on every call. The payload has no request ID, and the schema has no unique client-operation key.

**Reasoning/reproduction path:** the first request commits but its response is lost; a browser/client retries the same payload. Both requests create separate Gift and commercial event rows, inflating Creator dashboard totals.

**Smallest safe remediation:** define a Subscriber-scoped Gift idempotency key and uniqueness/recovery contract. This changes frozen commercial semantics/schema and therefore requires HUMAN_GATE.

**Human decision and implemented remediation (2026-09-28):** the approved contract is: **“Same Subscriber + same Gift idempotency key → at most one durable Gift effect.”** Migration `008_gift_idempotency.sql` adds nullable `gift_events.idempotency_key` and a partial unique index on `(subscriber_id, idempotency_key)` for non-null keys; historical rows may remain null. New Gift actions generate `crypto.randomUUID()` client-side and retain it until confirmed success. The route requires and validates the UUID, recovers a matching stored Gift with HTTP 200, returns HTTP 409 for Creator/Gift/source/context conflicts, and keeps initial creation at HTTP 201. `gift_events` and `creator_commercial_events` remain in one transaction. `INSERT ... ON CONFLICT DO NOTHING` makes the unique Gift row authoritative, and only the insert winner writes `GIFT_SENT`. F-01 remains the route's first operation and no real-payment, payment-intent, outbox, queue, worker, pricing, entitlement, dashboard-design, relationship-state, or Creator-sentiment behavior was added or changed.

### F-08 — Human Takeover has no durable state (P2)

**Evidence:** messages preserve `source='human'` and Creator interfaces can send direct or pending replies. No schema field or active continuity state represents “Twin paused/taken over,” and `/api/chat` does not query such state. The only pending-human block found is an input to Presence evaluation, whose delivery caller is development-only.

**Impact:** the repository supports human appearances and human-authored messages, but not an explicit ongoing takeover that suppresses later Twin turns. It is ambiguous whether takeover is intended to last one message, until Creator release, or only during a send operation.

**Smallest safe remediation:** product/human decision first; then model an explicit state and enforce it consistently in chat, Presence, Creator UI, and recovery paths. No state was invented by this audit.

**Human-approved future direction, recorded only (2026-09-28):** Human Takeover should eventually be adaptive rather than a fixed timeout. Potential signals include Conversation Heat, frequency/momentum, content, Relationship Depth, Open Loops or Pending Human Reply, recent Creator activity, Subscriber response pattern, both parties' local time, and weak contextual inputs such as weather. Explicit Creator control is authoritative over inference, with controls equivalent to “Let my Twin continue” and “I’ll take it from here.” JUME may recommend handoff as availability declines, for example: “Need to step away? Your Twin can stay with Alex and keep the conversation flowing.” It may also suggest a context-aware Human handoff sentence such as “I need to run for a bit, but keep telling me — I want to hear what happened next.” Any sentence represented as Human Creator speech requires Creator approval before sending. Explicit Creator handoff outranks adaptive inference, and Creator Sentiment Authority remains unchanged. F-02 implemented none of this state, inference, recommendation, UI, or sending behavior; F-08 remains unresolved implementation work.

## 8. P3 hardening findings

### F-09 — fallback source is not durable operational evidence

`replit.md` explicitly documents local fallback when no LLM key exists, and fallback output still passes relationship authority and post-generation gates. This is therefore not classified as an accidental unsafe bypass. However, `generationSource` exists only in the in-process turn result; production persistence stores the result as `creator/twin` without durable provider/fallback provenance. Provider failure logs only a warning and silently changes the generation source visible to operations. A human should decide whether production requires fail-closed behavior, metrics, or non-user-facing provenance. No output disclosure change is implied.

### F-10 — commercial view deduplication can race

The public Creator profile performs `hasRecentCommercialEvent` and then a separate insert for campaign/profile/Treat/promotion view analytics. There is no uniqueness constraint covering the deduplication window. Concurrent requests with the same attribution key can both observe no row and insert duplicates. This affects analytics, not entitlement. A durable key/window design would require schema and frozen commercial review.

## 9. Development-vs-production boundary review

- Every route under `app/api/dev` contains a `NODE_ENV === "development"` gate (or the equivalent inverse check) and returns 404/unavailable outside development.
- Every page under `app/dev` uses `notFound()` outside development.
- development Subscriber review identity substitution is signed, bound to the operator/session target, and returns null outside development.
- synthetic unlinked Subscriber fallback in `subscriberForUser` is development-only. Production returns no Subscriber.
- Creator preview is development-only, Creator-owner scoped, limited to `beta-b`, and requires a unique relationship.
- protected-media review fixtures and Presence lifecycle simulations are development-gated.
- `/creator/brain` remains a public hard-coded local simulator noted by the existing private-beta evidence; it does not authorize database access or mutate relationship state.
- **Original F-01 exception, now remediated:** mock subscription and Gift semantics remain on their existing ordinary route paths, but both POST handlers now fail closed outside `NODE_ENV=development` before any commercial state access or mutation. Development retains the disclosed prototype/no-payment behavior.
- OpenAI configuration is optional in every environment; the documented local fallback is reachable in production unless an external deployment policy prevents it (F-09).

## 10. Frozen-boundary review

Repository governance was preserved:

- Conversation Surface v0.3.1: frozen; no source in that boundary changed.
- Development MVP Security gate: closed only for documented authorization/isolation scope; this audit does not broaden the claim.
- Private Presence & Relationship Memory v0.1: preserved as frozen with incomplete canonical evidence.
- Relationship Presence v0.2: frozen; its engine, lifecycle rules, and tests were not changed.
- Relationship Economy v0.1: frozen. F-01 and F-07 changed only under their explicit scoped approvals. F-07 is a narrow versioned evolution adding one nullable Gift idempotency field/index and retry semantics; Gift meaning, pricing, entitlement, Top Supporter semantics, dashboard design, relationship depth, and Creator Sentiment Authority remain unchanged.
- Messenger Lab v0.2 and Conversation Design System v1: frozen study files were not changed.
- Production Conversation Migration Slice 1: accepted/frozen and untouched.
- Production Conversation Migration Slice 2: remains implemented, ready for human visual review, and **NOT FROZEN**. No visual acceptance or freeze was inferred.
- Protected Media v0.1: implemented/not frozen with incomplete freeze evidence. The only code remediation is within this non-frozen area and enforces an already explicit image-only invariant.

No frozen subsystem was reopened for cleanup. The F-07 change is the explicitly approved versioned evolution recorded above; no status/freeze document was changed and no subsystem was frozen again.

## 11. Automatic remediations performed

One remediation was performed:

1. Added `isProtectedMediaContentTypeCompatible` in `lib/protectedMedia.ts`.
2. Added a PATCH guard in `app/api/creator-platform/content/[id]/route.ts` so attached protected images must remain `PHOTO`.
3. Added a focused unit test in `tests/protected-media.test.ts`.

Why it qualified:

- schema, upload validation, MIME delivery, and storage bytes all establish the intended image-only invariant;
- the fix is small, defensive, and does not alter entitlement, audience, monetization, schema, After Dark, or frozen presentation behavior;
- unprotected legacy video remains allowed;
- deterministic coverage exists.

No other finding met all automatic-remediation conditions.

### Human-approved F-01 remediation

F-01 was not automatically remediated. After explicit HUMAN_GATE approval, the two mock commercial POST handlers were given the smallest server-side boundary: a shared exact Development predicate and an immediate non-Development 403 response. Four deterministic route tests cover Development pass-through and non-Development fail-closed behavior for both operations. F-02 through F-10 were not changed.

### Human-approved F-02 remediation

F-02 was implemented only after explicit HUMAN_GATE approval of the current-turn contract. Pending Human Reply uses a waiting mode on the existing relationship advisory lock; it does not create a second lock system or a Human Takeover subsystem. A database-free deterministic scheduler test establishes contention order without sleeps, and a disposable-database regression fixture records the real PostgreSQL message-order assertion when such a target is available. At that checkpoint, F-03 through F-10 were not remediated.

### Human-approved F-03 remediation

F-03 was implemented only after explicit HUMAN_GATE approval of the durable Relationship Truth principle. Automatic recovery is limited to one persistence retry with the existing request ID; persistent failure uses the existing non-success client behavior and never presents an uncommitted Creator/Twin response. At that checkpoint, F-05 through F-10 were not remediated.

### Human-approved F-05 remediation

F-05 was implemented only after explicit HUMAN_GATE approval of the monotonic deletion contract and its single-field schema evolution. The content row itself is the temporary cleanup-pending record until successful object and parent-row deletion. Existing entitlement meaning, audience rules for active content, Creator ownership, private storage, and protected-media cascading remain unchanged. F-06 through F-10 were not remediated.

### Human-approved F-07 remediation

F-07 was implemented only after explicit HUMAN_GATE approval of the Subscriber-scoped key, replay, conflict, and schema contract. Deterministic tests cover validation, first creation, replay, conflict, intentional repeats, cross-Subscriber scope, injected concurrency, failure rollback, client key retention, aggregate count, and the unchanged F-01 boundary. A PostgreSQL concurrency fixture is present but was not run without a confirmed disposable Development database. F-06 and F-08 through F-10 were not remediated.

## 12. HUMAN_GATE findings

F-01, F-02, F-03, F-05, and F-07 received the explicit human authorizations described above. Human review/authorization is still required before acting on:

1. **F-06:** approve a production Presence invocation architecture while preserving frozen v0.2 behavior.
2. **F-08:** approve the implementation contract for the recorded adaptive Human Takeover direction before adding state, inference, controls, recommendations, or Creator-approved handoff speech.
3. **F-09:** decide production provider fallback/observability policy.
4. **F-10:** approve any commercial analytics uniqueness/schema change.

No automatic deploy, production data mutation, major schema/product change, monetization change, After Dark/adult-policy change, or subsystem freeze was attempted.

## 13. Test/verification evidence

Test side effects were inspected before execution. Database-backed tests create isolated UUID fixtures and clean them up, but the active `DATABASE_URL` target was not established as a disposable development database. The broad run therefore explicitly unset `DATABASE_URL`.

Results:

- Focused protected-media test: **11 passed, 0 failed**.
- Broad safe repository regression with `DATABASE_URL` unset: **223 tests discovered; 218 passed; 0 failed; 5 skipped**.
- The five skips were the known database-backed Gift persistence, Creator readiness, Presence settings round-trip, Presence deduplication, and tenant-isolation fixtures.
- `tsc --noEmit`: passed.
- Next.js production build: passed; all application/API routes compiled and 22 static pages generated.
- No provider, storage, external delivery, or database write was performed by verification.

F-01 remediation verification is recorded separately from the original audit run:

- Focused environment-boundary tests: **4 passed, 0 failed**.
- Relevant safe commercial regression with `DATABASE_URL` unset: **31 tests discovered; 30 passed; 0 failed; 1 database-backed test skipped**.
- Broad safe repository regression with `DATABASE_URL` unset: **227 tests discovered; 222 passed; 0 failed; 5 database-backed tests skipped**.
- `tsc --noEmit`: passed.
- Next.js production build: passed; all application/API routes compiled and 22 static pages generated.
- The route tests execute the real POST handlers. Development reaches the existing authentication boundary; production receives the fail-closed response before authentication, parsing, or database access.
- Database-backed mutation verification was not run because no disposable Development database was confirmed.

F-02 remediation verification is recorded separately from the original audit run:

- Focused deterministic serialization tests: **2 passed, 0 failed**.
- Relevant conversation, authority, isolation, Subscriber-flow, and tenant regression with `DATABASE_URL` unset: **39 tests discovered; 38 passed; 0 failed; 1 database-backed test skipped**.
- Broad safe repository regression with `DATABASE_URL` unset: **229 tests discovered; 224 passed; 0 failed; 5 database-backed tests skipped**.
- `tsc --noEmit`: passed.
- Next.js production build: passed; all application/API routes compiled and 22 static pages generated.
- The database-free F-02 test uses explicit promise barriers and a deterministic relationship-scoped lock manager; it does not use sleeps or timing assumptions.
- The tenant database fixture now contains a real PostgreSQL contention regression that holds the Twin relationship lock, starts Pending Human Send, persists the in-flight Twin exchange, releases the lock, and asserts the accepted Human message has the later `message_order` with no later Twin row. It was not executed because no disposable Development database was confirmed.

F-03 remediation verification is recorded separately from the original audit run:

- Focused deterministic durability tests: **4 passed, 0 failed**.
- Relevant chat, handoff, authority, continuity, presentation, F-02 serialization, isolation, and tenant regression with `DATABASE_URL` unset: **59 tests discovered; 58 passed; 0 failed; 1 database-backed test skipped**.
- F-02 serialization subset: **2 passed, 0 failed**.
- Broad safe repository regression with `DATABASE_URL` unset: **233 tests discovered; 228 passed; 0 failed; 5 database-backed tests skipped**.
- `tsc --noEmit`: passed when run after Next.js finished regenerating `.next/types`.
- Next.js production build: passed; all application/API routes compiled and 22 static pages generated.
- The focused tests inject first-attempt and persistent persistence failures without timing or database effects. They verify same-request-ID recovery, unchanged success, retryable 503 failure, absence of fabricated exchange fields, draft preservation, and removal of the legacy false-success shape.

F-05 remediation verification is recorded separately from the original audit run:

- Focused deterministic deletion lifecycle: **10 tests discovered; 9 passed; 0 failed; 1 database-backed test skipped**.
- Protected Media regression: **22 tests discovered; 21 passed; 0 failed; 1 database-backed test skipped**.
- Relevant deletion, PATCH, delivery, entitlement, projection, isolation, Subscriber-flow, and tenant regression: **57 tests discovered; 55 passed; 0 failed; 2 database-backed tests skipped**.
- Broad safe repository regression with `DATABASE_URL` unset: **244 tests discovered; 238 passed; 0 failed; 6 database-backed tests skipped**.
- `tsc --noEmit`: passed.
- Next.js production build: passed; all application/API routes compiled and 22 static pages generated.
- Deterministic fakes cover intent failure before storage, ordering, storage failure, retry, missing objects, final database failure, legacy content, and concurrent attempts. Source-contract assertions cover authentication order, tenant-scoped row locking, monotonic PATCH predicates, projection/delivery filtering, migration shape, and the existing cascade.
- The migration and database cascade fixture were not executed because no disposable Development database was confirmed. No database or object-storage mutation occurred during verification.

F-07 remediation verification is recorded separately from the original audit run:

- Focused F-07, Gift-menu, and F-01 regression: **25 tests discovered; 23 passed; 0 failed; 2 database-backed tests skipped**.
- Relevant Gift, commercial-event, campaign/dashboard-model, Relationship Economy, profile, and F-01 regression: **62 tests discovered; 60 passed; 0 failed; 2 database-backed tests skipped**.
- F-01 environment-boundary subset: **4 passed; 0 failed**.
- Broad safe repository regression with `DATABASE_URL` unset: **254 tests discovered; 247 passed; 0 failed; 7 database-backed tests skipped**.
- `tsc --noEmit`: passed before and after the production build.
- Next.js production build: passed; all application/API routes compiled and 22 static pages generated.
- `git diff --check`: passed.
- Deterministic fakes cover first creation, matching replay, conflicting reuse across every approved intent dimension, intentional repeated Gifts, cross-Subscriber key reuse, concurrent convergence, insert/commercial failure, aggregate count, and client retention/clearing. Source-contract assertions cover the F-01 order, existing authorization/entitlement/menu gates, migration shape, UUID generation, and client key transmission.
- The real PostgreSQL uniqueness/concurrency fixture was not executed because no disposable migrated Development database was confirmed. Verification explicitly unset `DATABASE_URL`; no database mutation occurred.

The earlier Slice 2 status remains separate repository evidence: its recorded latest verification was 222 passing tests and `READY_FOR_JUME_PRODUCTION_CONVERSATION_MIGRATION_SLICE_2_VISUAL_REVIEW`. The original audit added one test, producing its separately recorded 223-test safe run; later remediation totals do not visually accept or freeze Slice 2.

## 14. Remaining uncertainty

- Database-backed integration tests were not executed against an unknown database target. Static/query inspection and pure tests support the findings, but concurrent lock behavior, schema constraints, and transaction behavior should be rerun on a confirmed disposable development database.
- No authenticated Subscriber/Creator browser session was available, so live UI flows and actual account-link configuration were not exercised.
- Replit object storage was not connected; stream failures, delete compensation, and private bucket configuration were inspected from code only.
- No OpenAI provider call was made; provider behavior was inspected and tested through repository fakes/local paths.
- No production infrastructure, scheduler, queue, webhook, or deployment configuration outside this repository was inspected. An external Presence worker or payment gate could exist, but repository evidence does not show one.
- F-08 now has approved future direction toward adaptive takeover and explicit Creator controls, but no implementation state machine, signal contract, lifecycle, or UI acceptance exists; it remains outside F-02.
- Security CLOSED remains scoped evidence, not penetration testing or production certification.
- F-01 route-boundary behavior is deterministically verified without a database; an end-to-end Development write was not freshly exercised because the available database target was not confirmed disposable.
- F-03 does not add the preferred future per-message `SENDING`/`SENT`/`Couldn't send · Tap to retry` presentation or a general client/network retry queue. Persistent failure uses the existing inline error plus restored draft; any new visible status treatment remains a separate Conversation Surface HUMAN_GATE.
- F-05 does not implement automatic/background cleanup. A marked row is safely retryable through another authorized DELETE, but a process crash requires a later request to resume physical cleanup.
- F-05 cannot return historical idempotent success after the content row is fully gone; without an authorized deletion-result tombstone, a repeat after completed deletion or a lost success response returns the existing 404.
- F-07's real PostgreSQL concurrent-insert fixture remains unexecuted until a disposable Development database with migration 008 is explicitly confirmed. The unique-index query shape and deterministic orchestration passed without database access.

## 15. Recommended next actions, without making product decisions

1. Human-review the scoped F-05 monotonic deletion implementation and verification evidence; do not interpret it as approval for background reconciliation or deletion cancellation.
2. Specify a production Presence invocation boundary that reuses, rather than changes, frozen v0.2 decision/deduplication behavior.
3. Convert the recorded F-08 direction into a separate implementation contract and HUMAN_GATE before adding takeover state, adaptive inference, controls, recommendations, or handoff speech.
4. Decide provider fallback observability as an explicit product/operations decision.
5. Run the seven skipped database integration tests, including the F-02 ordering, F-05 cascade, and F-07 concurrency fixtures, only after confirming the target is disposable Development data with migrations through 008 applied.

The **next step only** is human review of the scoped F-07 idempotent Gift checkpoint on this branch. F-06 and F-08 through F-10 remain outside this remediation scope; no payment integration or further Relationship Economy evolution is authorized.
