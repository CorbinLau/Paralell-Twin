# JUME Production Conversation Slice 2 — Creator Cluster Feasibility Audit v0.1

**Date:** 2026-09-27

**Status:** Read-only feasibility audit; Slice 1 remains accepted and frozen under `JUME_PRODUCTION_CONVERSATION_MIGRATION_SLICE_1_ACCEPTED_FROZEN`.

## Scope and method

This audit inspected the current schema, production read/write paths, presentation types, and deterministic review fixture. It did not query live conversation rows or alter code, CSS, schema, APIs, fixtures, beta-b data, or frozen studies. No production message contents or actual time-gap distribution were inspected, so the report assesses what the persisted model and renderer can support, not the frequency of particular patterns in production.

## Source-of-truth path

| Stage | Current path and behavior |
|---|---|
| Storage | `conversation_messages` stores `id`, generated `message_order`, `relationship_id`, `role`, `source`, `content`, `created_at`, reply/request links, and optional `delivery_payload` (`db/schema.sql:93-115,588-600`). Role is constrained to `subscriber` or `creator`; source is constrained to `human` or `twin`. Delivery payload is JSON metadata, not a media blob. |
| Writers | Subscriber messages are persisted as `subscriber/human`; ordinary Twin replies as `creator/twin` in the same transaction (`lib/conversation.ts:169-192`). Creator-console replies are `creator/human`; after a newly inserted human reply, the writer attempts to record a separate Human Appearance event (`lib/conversation.ts:271-309`). Proactive presence sends also persist `creator/twin` rows, with delivery metadata (`lib/presenceHistory.ts:175-205`). |
| Read API | `/api/chat/messages` resolves one authorized Subscriber relationship or Creator-owned development preview, calls `getLiveMessages`, and returns its message array with the relationship Creator’s canon display name (`app/api/chat/messages/route.ts:9-27`). |
| Database read and DTO | `getLiveMessages` filters on one `relationship_id` and orders by `message_order`; it does not select that order field into the DTO (`lib/conversation.ts:61-68`). `toLiveMessage` maps `subscriber` to UI sender `me`, `creator` to `them`, preserves `source`, converts `created_at` to ISO `createdAt`, and parses supported delivery metadata (`lib/conversation.ts:14-59`). |
| Page transformation | `/chat/[slug]` fetches the API array, performs shallow shape checks, and stores the returned array without sorting it (`app/chat/[slug]/page.tsx:34-65`). Successful POST responses replace the optimistic Subscriber row with the saved Subscriber/Twin pair in returned order (`app/chat/[slug]/page.tsx:90-137`). |
| Presentation | `ConversationPresentation` receives `sender`, optional `source`, optional `createdAt`, text, and optional delivery metadata; it maps one presentation item per array entry and does not sort or cluster messages (`components/ConversationPresentation.tsx:23-34,150-197`). The review fixture supplies hand-authored messages through this same component; it is not persisted production data (`app/dev/conversation-slice-1-review/ConversationSlice1Review.tsx:18-96`). |

## Field-level feasibility

| Field / record | Available information | Clustering use and limits |
|---|---|---|
| `relationship_id` | Required on each stored row; the read query filters to one relationship (`db/schema.sql:96`; `lib/conversation.ts:61-68`). | Strong relationship boundary. The presentation array is already scoped to one relationship; if lists are ever combined, do not group across relationship IDs. |
| `role` | `subscriber` or `creator` (`db/schema.sql:97`). | Distinguishes Subscriber from Creator-side rows. `toLiveMessage` maps these to `me` and `them` respectively (`lib/conversation.ts:49-57`). A Subscriber row is a hard Creator-cluster boundary. |
| Thread Creator identity | The read API returns the relationship Creator’s canon display name once, and the page passes it to the shared presentation (`app/api/chat/messages/route.ts:16-23`; `app/chat/[slug]/page.tsx:54-56,165-174`). | All Creator rows in this one relationship render under the same visible Mia identity. There is no per-message Creator actor/display-identity field. |
| `source` | Required `human` or `twin` on stored rows (`db/schema.sql:98`). | Combined with `role`, distinguishes Subscriber/human, Creator/human, and Creator/Twin. Twin↔human transitions are reliable presence-source boundaries even though both Creator-side messages display as Mia. It does not identify a particular human operator or provide a cluster ID. |
| `message_order` | Generated identity column; the relationship read is explicitly ordered by it and an index supports that order (`db/schema.sql:95,114-115`; `lib/conversation.ts:61-68`). | Authoritative adjacency for the current API array. It is not exposed in `LiveMessage`; a presentation helper should consume the array order, not reconstruct order from timestamps or UUIDs. The schema has an index but no separate declared unique constraint on this column. |
| `created_at` / `createdAt` | Non-null timestamp with `DEFAULT now()`; converted to ISO by the DTO (`db/schema.sql:100`; `lib/conversation.ts:49-57`). | Suitable for display and technically available for an optional gap limit, but not for ordering. Subscriber/Twin inserts in one transaction can share the transaction timestamp. No production gap threshold or inspected row distribution justifies a threshold now. |
| `request_id`, `reply_to_message_id`, `pending_reply_id` | Idempotency, reply linkage, and human-handoff association (`db/schema.sql:101-103`; `lib/conversation.ts:169-192`). | Useful for turn/reply relationships, but not a complete or general presence-cluster identity. Do not use these as substitutes for `role`/`source`/array adjacency. |
| `delivery_payload` | Supported modalities include `TEXT`, synthetic/recorded voice, photo, short video, text-media, and voice-media; it may include `mediaId`, voice provenance, and fixture status (`lib/conversation.ts:14-46`). | Modality does not change the row’s Creator role or source, so it need not alter basic cluster boundaries. Voice provenance describes the media, not who authored the message. The shared presentation’s delivery type omits `mediaId` and currently renders only modality/provenance labels (`components/ConversationPresentation.tsx:29-33,167-186`). |
| Human Appearance event | A separate `PRESENCE_HISTORY` continuity record linked to a human Creator message, with `kind`, `sourceMessageId`, and `observedAt` metadata (`db/schema.sql:291-316`; `lib/relationshipEvents.ts:7-62`). | Not in the chat GET result and not a message type. It is recorded only when a prior delivered Twin Presence message exists in the same relationship (`lib/relationshipEvents.ts:32-50`), and the check is for any earlier delivered Twin row, not only the immediately previous row. It is not a transition-only cluster marker. |
| Creator media / protected media | Creator media assets and protected originals live in separate tables; protected originals link to an audience-controlled content item (`db/schema.sql:367-405,460-508`). | These records do not themselves add message authorship or clustering fields. A conversation `mediaId` does not prove authorization or entitlement and is not a declared foreign key to protected media. Cluster membership must never grant media access. |

## Deterministic boundaries supported now

- **Different relationship:** never group across relationships. The current message fetch is already relationship-scoped.
- **Subscriber message:** any `role=subscriber` / `sender=me` ends a Creator cluster.
- **Creator source transition:** `creator/twin` to `creator/human` and `creator/human` to `creator/twin` both start a new Mia presence cluster. Keep the existing Mia message grammar; do not add a separate Human Appearance bubble grammar.
- **Consecutive Creator rows with the same explicit source:** eligible to share a presentation cluster when they are adjacent in the API’s existing ordered array and belong to the same relationship.
- **Missing or invalid provenance:** do not join a Creator row whose `source` is absent or invalid to a source-aware cluster. Treat it as a singleton/boundary until its provenance is known.
- **Non-message events:** current chat reads contain only `conversation_messages`; continuity/presence records and typing status are not rows in this array. If a future timeline surfaces a system or platform event, it must terminate the cluster rather than be skipped over.
- **Media modality:** modality alone need not split a cluster. Each message remains its own message and media authorization remains independent.

## Human Appearance decision

**Choice B:** human Creator takeover should begin a new Mia presence cluster while retaining the same Mia message grammar. Do the same for Twin → human and human → Twin transitions, because the persisted `source` changes while the visible Creator identity remains the same.

This boundary can be derived from adjacent persisted Creator rows without consulting the Human Appearance event. That event is supplementary relationship metadata, not a complete transition log: it is created only for a human Creator message when any earlier delivered Twin Presence message exists, rather than only at an immediate Twin-to-human transition. Successive human messages may therefore each have a linked event after a Twin delivery; do not split every such event into a new cluster. If future requirements need to identify every human appearance as a semantic event—including cases without a prior delivered Twin—or identify the specific human actor, the current event/row metadata is insufficient for that stronger claim.

## Ambiguities and safeguards

- `source` is optional in the shared presentation type and page validation allows it to be absent (`components/ConversationPresentation.tsx:23-34`; `app/chat/[slug]/page.tsx:48-53`). The optimistic Subscriber row omits it, and the unsaved local Twin fallback also omits it (`app/chat/[slug]/page.tsx:90-95,117-121`). A Subscriber remains a boundary by sender; an unsaved Creator fallback must not be merged into a source-specific group.
- Persisted rows do not contain an explicit `cluster_id`, `presence_id`, or human actor ID. The `role` + `source` pair identifies the broad authorship source, not the identity of a specific person.
- `created_at` can tie within a transaction and must not be used to infer adjacency. The API’s ordered array is reliable for current persisted messages; `message_order` itself is not returned to the browser.
- System/platform messages are not currently representable in `conversation_messages` and are not merged into the chat GET result (`db/schema.sql:97-100`; `app/api/chat/messages/route.ts:16-23`). Their future inclusion would require an explicit boundary rule.
- Real production row contents and time gaps were not queried. The deterministic review fixture proves the renderer accepts consecutive Creator-side messages, but does not establish production frequency or a useful gap threshold.
- Protected-media identity and entitlement are not present in the conversation delivery DTO. Media may later use the same adjacency helper, but secure media resolution and authorization need separate handling before playable media is rendered.

## Recommendation

**READY_WITH_PRESENTATION_ONLY_HELPER**

The stored fields and current ordered API array are sufficient for deterministic presentation grouping of persisted messages. The smallest safe Slice 2 implementation would be a pure helper over one relationship’s existing message array:

1. Group only adjacent `sender=them` messages with an explicit, recognized `source`.
2. Keep messages together only while `source` is unchanged; split at every Subscriber, unknown/missing source, relationship boundary, or surfaced non-message event.
3. Do not add a time-gap rule in the first implementation. The current order field already defines adjacency; no supported threshold was established by this audit.
4. Preserve each message’s text, timestamp, delivery payload, and existing Mia grammar. Human/Twin source boundaries affect cluster layout only; they do not grant media access or change authorship.

No schema or API change is required for that limited scope. A minimal data change should be considered only if Slice 2 requires explicit presence/actor identity beyond the existing `human`/`twin` source distinction, or requires message-level protected-media entitlement.

## Verification and change boundary

- Read-only inspection of schema, migrations, message writers/readers, page transformation, and shared presentation.
- No live Subscriber or Creator conversation content was queried.
- No code, CSS, schema, API, fixture, beta-b data, or frozen study was changed; only this audit document is created.
- No product behavior changed and nothing was published.

READY_FOR_JUME_PRODUCTION_CONVERSATION_SLICE_2_CLUSTER_FEASIBILITY_REVIEW