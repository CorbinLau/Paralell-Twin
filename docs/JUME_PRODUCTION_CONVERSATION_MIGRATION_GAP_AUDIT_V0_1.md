# JUME Production Conversation Migration Gap Audit v0.1

**Date:** 2026-09-27
**Status:** Audit only — no production migration performed
**Frozen references:** `JUME_MESSENGER_LAB_V0_2_ACCEPTED_FROZEN` and `JUME_CONVERSATION_DESIGN_SYSTEM_V1_ACCEPTED_FROZEN`

## 1. Scope and confidence

Inspected the shared production chat route used by `/chat/emma` and `/chat/beta-b?creatorPreview=1`, its API/read model, shared CSS, and the beta-b preview component only to understand its separate development controls. No messages were sent and no preview controls were activated.

The local preview browser had no authenticated session. The chat shells rendered, but their data requests returned 401 responses; the beta-b preview also reported that its controls were unavailable for this account. Therefore this audit verifies the current source architecture and unauthenticated shell appearance, not the contents of a live authenticated Subscriber conversation or Creator-owned fixture. No beta-b data was changed.

## 2. Finding in brief

Both routes use the same `app/chat/[slug]/page.tsx` page, message list, composer, and `app/globals.css` styles. The beta-b route adds a development-only banner and `CreatorBPresencePreview`; it does not use a second Conversation renderer. The frozen Brand Lab specimens are guidance, not production components to copy.

The production surface is currently a wide, highly rounded chat card with a marketing-style introduction, persona selector, large gradient bubbles, and one generic thread label. It renders every persisted message as its own bubble. The client does not show message source, Creator identity per cluster, message times, or Today/Yesterday markers. The current voice/photo/video delivery cards are descriptive text only, not playable or viewable media.

The accepted system can be adapted through small presentation changes in the shared chat page and chat-scoped CSS. The highest-risk work is derived grouping, Human Appearance presentation, and any real media rendering: these must remain separate from persistence, provenance, ordering, entitlement, and authorization.

## 3. Current production architecture

| Concern | Current implementation |
|---|---|
| Shared surface | `app/chat/[slug]/page.tsx` resolves the slug and renders both routes. `Nav`, the header, persona controls, messages, and composer are shared. Preview state changes copy, adds the development panel, and labels the simulated Subscriber composer. |
| Styling | Conversation selectors live in `app/globals.css`; there is no production-only Conversation component stylesheet. The Brand Lab's `ConversationDesignSystem.tsx` and `MessengerLab.tsx` are separate development studies. |
| History | `app/api/chat/messages/route.ts` resolves either the normal Subscriber relationship or the restricted Creator preview relationship and returns the conversation, active Creator name, and personas. `lib/conversation.ts` supplies the live messages in `message_order`; the client refreshes from this canonical history. |
| Sending | `app/api/chat/route.ts` authenticates and resolves the relationship, applies its existing turn lock, request deduplication, response pipeline, and persistence. The page optimistically displays the Subscriber message and reconciles the saved exchange by IDs. |
| Message representation | The client message shape has `sender: "me" | "them"`, optional `source: "human" | "twin"`, and optional delivery metadata. The renderer uses `sender` and `text`, then optionally displays a delivery card. It does not use `source` to distinguish Twin and human Creator rendering. |
| Preview | `creatorPreview=1` is read after mount. Server-side preview access is limited to development beta-b and its authorized Creator relationship; it does not sign in as or link a Subscriber. `components/CreatorBPresencePreview.tsx` is preview-only and calls the development subscriber-experience endpoint. |
| Media | The chat renders labels and fixture disclaimers, not `<audio>`, `<video>`, or `<img>` content. Protected media is delivered by the separate `app/api/media/[mediaId]/route.ts` path after authorization in `lib/protectedMedia.ts`. |

The production renderer displays one `.bubble` per message row. Existing newline formatting is preserved inside that bubble; backend `parts` are not currently used to produce a visual cluster. Persisted ordering is `message_order`, not a presentation timestamp.

## 4. Frozen v1 target

The accepted target is a quiet, private one-to-one conversation where the Creator is legible through cluster identity and conversational rhythm rather than repeated bubble chrome. Subscriber messages are contained; Twin messages are open conversational text. The Creator identity appears at a cluster start, then continues without repeating an avatar or name on every message.

Human Appearance is a **presence change, not a message type**. A small signature belongs to the relevant Creator cluster identity, not to every human-authored message. The frozen specimen uses provisional reference values such as 13px message radius, 8px cluster / 22px conversation spacing, 38px / 25px header and cluster avatars, 52px composer height, and 13px message / 11px utility text. These are guidance from the development specimen, not production tokens to copy globally.

JUME remains relatively stable and warm-neutral with restrained violet. Temporary Heat is only a possible presentation context; it is not a relationship score or a trigger for After Dark. After Dark is a separate, explicit future surface.

## 5. Gap matrix

**Priority:** P0 = required for v1 correctness; P1 = important identity/polish; P2 = optional/future.
**Risk:** risk to protected behavior if the gap is migrated carelessly, not a severity rating for the current implementation.

| Area | Current production vs. frozen target | Priority / risk | Likely presentation files |
|---|---|---|---|
| 1. Conversation container / viewport | Desktop uses a 1040px scene, an outer “Stay a little longer” introduction, and a large rounded shell. The target is a quieter, narrower one-to-one thread. Preserve the page and its copy unless separately approved; restyle and size the conversation rather than copying the specimen page. | P0 / MEDIUM | `app/chat/[slug]/page.tsx`; `app/globals.css` |
| 2. Creator header / identity | Production shows an initial in a gradient circle, a green dot, “Here, when I can be,” and a star. The target is Creator identity with a portrait and quiet private-conversation context. Do not invent a profile image or turn the green dot into a live/online claim. | P1 / MEDIUM | `app/chat/[slug]/page.tsx`; `app/globals.css`; existing Creator identity source |
| 3. Subscriber message grammar | Subscriber messages are 15px, gradient-filled bubbles with 21px corners. The target is a contained warm-neutral/violet treatment with a quieter, approximately 13px radius. | P0 / LOW | `app/globals.css` |
| 4. Twin message grammar | Every `sender="them"` message uses the same bordered white bubble. The target uses open, conversational Creator text; Creator identity is carried by the cluster, not each bubble. | P0 / MEDIUM | `app/chat/[slug]/page.tsx`; `app/globals.css` |
| 5. Message clustering | The page maps each row to a separate bubble. V1 carries Creator identity once per cluster. A visual grouping layer is possible, but must retain every row, ID, source, `message_order`, and reply relationship; never merge or reorder persisted messages. | P0 / HIGH | `app/chat/[slug]/page.tsx`; `lib/conversation.ts`; `app/globals.css` |
| 6. Creator cluster identity | The production thread has no Creator name/avatar at message-cluster starts or continuation treatment. Add identity at a derived cluster boundary and suppress it on continuations, while retaining the header identity. | P0 / HIGH | `app/chat/[slug]/page.tsx`; `app/globals.css` |
| 7. Human Appearance micro-signature | The data distinguishes `source="human"` from `"twin"`, but the Subscriber renderer ignores it. Human Creator authorship and the separate `HUMAN_APPEARANCE` relationship event are not interchangeable: the event has its own eligibility/provenance rules. If implemented later, attach one tiny signature to the relevant Creator cluster identity—not to each message and not from `source="human"` alone. Consecutive human Creator messages can share one visual cluster without changing the underlying events. | P0 / HIGH | `app/chat/[slug]/page.tsx`; `app/globals.css`; read-only presentation use of `lib/conversation.ts` / `lib/relationshipEvents.ts` |
| 8. Timestamps | No per-message time is rendered in the production thread. V1 shows subdued times. Add presentation labels only from existing canonical message data; do not sort by display time. | P0 / MEDIUM | `app/chat/[slug]/page.tsx`; `lib/conversation.ts`; `app/globals.css` |
| 9. Today / Yesterday markers | The only current thread label is the static “A little moment, just for this conversation”; it is not a date marker. V1 uses quiet Today/Yesterday separators. Derive separators without changing message order or persisted history. | P0 / MEDIUM | `app/chat/[slug]/page.tsx`; `app/globals.css` |
| 10. Spacing / density | Current bubbles use 14px desktop / 12px mobile flex gaps, generous padding, and wide bubbles. V1 is more compact within a cluster and leaves more space between turns. | P0 / LOW | `app/globals.css` |
| 11. Voice | `SYNTHETIC_VOICE` and `RECORDED_VOICE` render as text cards with provenance notes; there is no player, waveform, transcript, or audio file in the chat UI. V1 offers a quiet voice-note presentation. Styling an existing placeholder is separate from adding playback. | P1 / HIGH | `app/chat/[slug]/page.tsx`; `app/globals.css`; do not bypass existing media services |
| 12. Creator photo | `PHOTO`/`TEXT_MEDIA` render as delivery labels, not a contextual photo moment. V1 places a photo outside ordinary text grammar. No image is currently rendered by this path; do not fabricate media or create a direct protected-media URL. | P1 / HIGH | `app/chat/[slug]/page.tsx`; `app/globals.css`; `app/api/media/[mediaId]/route.ts`; `lib/protectedMedia.ts` |
| 13. Creator video | `SHORT_VIDEO`/`VOICE_MEDIA` exist in delivery metadata, but this chat path displays only text labels and fixture disclaimers. V1's video example is explicitly static. Real preview or playback is future work and must use the existing authorization path. | P2 / HIGH | `app/chat/[slug]/page.tsx`; `app/globals.css`; `app/api/media/[mediaId]/route.ts`; `lib/protectedMedia.ts` |
| 14. Utility / system messages | The thread has a generic static dayline and the composer has a disclosure that the Creator and authorized Twin may both be here. V1 uses rare, quiet utility context. Restyle without deleting or rewriting disclosure copy; any copy/consent change needs separate approval. | P1 / MEDIUM | `app/chat/[slug]/page.tsx`; `app/globals.css` |
| 15. Composer | The current functional textarea/send form is taller and more prominent than the 52px quiet specimen composer. Restyle its frame and controls while preserving Enter/Shift+Enter, disabled conditions, error/retry behavior, form submission, labels, and safe-area padding. | P1 / MEDIUM | `app/chat/[slug]/page.tsx`; `app/globals.css` |
| 16. Mobile layout | At 390×844 the scene and shell are full-width, the intro is hidden, and there is no horizontal page overflow. V1's 390px specimen retains 12px page margins. The current full-bleed treatment and fixed reserved height are production assumptions to review, not proof of a broken layout. | P0 / MEDIUM | `app/globals.css`; `components/Nav` |
| 17. Desktop layout | At 768px the production chat is 717px wide; at 1280px it is 1040px wide. The specimen conversation is capped at 640px. Narrowing the thread and reducing marketing-style chrome would better match the quiet one-to-one target. | P1 / MEDIUM | `app/globals.css`; `app/chat/[slug]/page.tsx` |
| 18. Temporary Conversation Heat | No production Heat state or algorithm was found. A future explicit presentation input/class could alter local rhythm without changing Relationship Depth, but there is no current source of that state. **FUTURE CAPABILITY — NOT REQUIRED FOR INITIAL MIGRATION.** | P2 / MEDIUM | Future presentation boundary only; no initial production file change |
| 19. JUME ☀️ atmosphere | The current surface uses pink/lilac gradients, translucent backgrounds, broad shadows, and a decorative star. V1 is more stable warm-neutral with restrained violet accents. Keep any palette change chat-scoped; do not make color react to Heat. | P1 / LOW | `app/globals.css` |
| 20. Future After Dark compatibility | There is no explicit surface variant or After Dark route in the production Conversation architecture. A separate future surface could share identity/history through an explicit boundary, but this is an architectural blocker to resolve in its own project—not an initial theme toggle or Heat state. | P2 / HIGH | Future route/surface boundary; do not change current chat/API |

## 6. Risk matrix and protected dependencies

| Migration activity | Risk | Why / guardrail |
|---|---|---|
| Chat-scoped color, type, radius, and spacing changes | LOW | Primarily CSS. Scope selectors to the Conversation; avoid changing global tokens or other routes. |
| Shell sizing, mobile viewport, composer layout | MEDIUM | Can affect scroll height, keyboard/safe-area behavior, focus, and the shared `Nav`. Verify at 390, 768, and 1280px. |
| Persona selector placement or styling | HIGH | The selector determines the next reply and persists selection in session storage. Keep every option, selected state, disabled state, accessibility label, and next-reply semantics. |
| Derived message clusters, timestamps, and date separators | HIGH | Preserve `message_order`, IDs, sender/source, delivery payload, reply linkage, live-region behavior, and automatic scroll. Display time must not become ordering authority. |
| Human Appearance signature | HIGH | `source="human"` is author provenance; `HUMAN_APPEARANCE` is a separately governed presence event. Do not create, suppress, or reinterpret events to achieve a visual cluster. |
| Voice/photo/video rendering | HIGH | Entitlement, signed access, Creator-only visibility, Twin permission, and protected-media delivery are not styling decisions. Do not create media playback or direct URLs in the chat renderer as part of a visual migration. |
| Preview route / presence controls | HIGH | Keep preview development-only, beta-b-only, account-link authorized, and isolated. Do not widen access or use its controls during the migration. |
| Heat / After Dark | HIGH if coupled to behavior | No production state exists. Do not infer Heat from relationship depth, spend, messages, or presence; After Dark must remain separately explicit. |

Protected behavior dependencies include:

- Conversation Surface v0.3.1, Relationship Brain, Relationship Memory, Open Loops, Presence delivery/deduplication, and Human Takeover.
- Human-authored message provenance and `HUMAN_APPEARANCE` event semantics in `lib/conversation.ts` and `lib/relationshipEvents.ts`.
- Protected Media authorization and signed delivery in `app/api/media/[mediaId]/route.ts` and `lib/protectedMedia.ts`. Audience and Twin permission remain separate; `HUMAN_ONLY`/Creator-only restrictions must not be inferred from visual presentation.
- Creator Learning, Creator Dashboard, subscriptions, Gifts, commercial events, authentication, account links, database/schema, and provider/API behavior.
- Preview-only identity resolution and controls. The Creator preview is not a production Subscriber session.
- Existing Composer behavior, persona selection, message IDs, ordering, persisted content, and response output.

## 7. Proposed migration phases

1. **Phase A — Foundation.** In chat-scoped styles, align the shell width, quiet JUME surfaces, typography, message radius, spacing, and composer appearance. Preserve all existing DOM controls and behavior in this first pass. Do not introduce global production tokens from the development specimen.
2. **Phase B — Message grammar and clusters.** Present Subscriber messages as contained messages and Twin replies as open Creator text. Add a presentation-only cluster view derived from canonical message order. Keep each underlying message separately keyed and sourced.
3. **Phase C — Human Appearance micro-signature.** Only after the cluster model is reviewed, attach the approved subtle signature to the Creator cluster identity associated with the existing appearance event. No event or message semantics change.
4. **Phase D — Voice and media presentation.** Restyle current descriptive/fixture cards. Add actual media rendering only in separately approved work that reuses existing authorization, entitlement, and signed-delivery paths.
5. **Phase E — Heat presentation capability.** Optional future work only after a real, separately governed presentation input exists. No Heat logic or relationship-depth changes in this migration.
6. **After Dark.** Keep as a separate future project with an explicit surface choice; not a phase of this migration.

## 8. Explicit DO-NOT-TOUCH boundaries

- Do not change route access, account-link checks, actor resolution, preview restrictions, or the `creatorPreview` contract.
- Do not alter Conversation APIs, provider behavior, canon, persona selection semantics, Relationship Brain, Memory, Open Loops, Presence eligibility/deduplication, or Creator Learning.
- Do not change message ownership, `source`, `message_order`, IDs, persisted rows, reply links, delivery payloads, retries, idempotency, or message ordering.
- Do not convert Human Appearance into a message type, add a “human/real/online” badge to each message, or make the signature imply an online guarantee.
- Do not change protected-media authorization, entitlements, signed access, Content Library permissions, storage, or `HUMAN_ONLY` semantics.
- Do not alter Creator Dashboard, subscription, Gift, or commercial event behavior.
- Do not mutate beta-b or any other data; do not publish.
- Do not copy Brand Lab components into production or treat their provisional token values as production decisions.
- Do not implement Heat or After Dark in this migration.

## 9. Recommended first implementation slice (not executed)

Make one presentation-only pass in `app/globals.css` over the shared chat shell, message surfaces, spacing, and composer. Keep the current `app/chat/[slug]/page.tsx` markup, API calls, message list mapping, persona controls, disclosure text, and all state transitions unchanged. This is small, visible on both routes, and easy to isolate or revert. Defer message grouping, timestamps, Human Appearance, and real media to their later phases because they need separate presentation/data-boundary review.

## 10. Rollback strategy

Keep each migration phase as a small isolated change. For the first slice, revert only its chat-scoped CSS diff if the visual result causes clipping, unreadable contrast, broken scrolling, or composer regressions; no data rollback should be needed. For later presentation-model phases, revert the view-model/rendering change as a unit and verify canonical history still renders in `message_order`. Never use a code rollback to change or restore database, beta-b, subscription, or media data.

Before accepting each phase, compare 390px, 768px, and 1280px; verify normal `/chat/emma` and restricted beta-b preview separately in authenticated sessions; confirm the existing composer, persona selection, refresh/retry, accessibility/live-region, and authorized-media behavior. Keep a checkpoint before any later structural renderer change.

## 11. Audit-only verification

- No production source, UI, behavior, API/provider behavior, database/schema, or frozen subsystem was changed.
- No beta-b data was mutated; no preview action or chat send was performed.
- Nothing was published.
- Responsive shell measurements had no horizontal page overflow at 390×844, 768×1024, or 1280×900. Measured scene/shell widths were 390px, 717px, and 1040px respectively. At 390px the production intro is hidden and the shell is full-width; at 768px the desktop layout applies.
- The authenticated contents of either route could not be inspected in the preview because the session was unauthenticated and data requests returned 401. Source review covers the rendering and authorization boundaries.
- Frozen study files were SHA-256 checked before and after this audit document was created; hashes are unchanged:

| Frozen file | SHA-256 |
|---|---|
| `app/dev/brand-lab/messenger-lab/MessengerLab.tsx` | `266a4edd06d07f04c1205ac2ec4d445c11e8beac6c6b1a9276b5eb8b367a8399` |
| `app/dev/brand-lab/messenger-lab/MessengerLab.module.css` | `6a98e6c4a8ef2fe01441f740677437ce45e664fd1d1021eacf4b5f04cb5932b4` |
| `app/dev/brand-lab/conversation-design-system/ConversationDesignSystem.tsx` | `291b4c1b0132554c3344a1164151225ce53e86d11c6e312c3ab7e3a8e8aa56fd` |
| `app/dev/brand-lab/conversation-design-system/ConversationDesignSystem.module.css` | `068c4aebca74b3656c5fdf69bd3fc64f9d1a6e7dbafe6f07bf5d6e661ed6e891` |

**Documentation added:** `docs/JUME_PRODUCTION_CONVERSATION_MIGRATION_GAP_AUDIT_V0_1.md`
**Memory files changed:** none

## Authenticated Runtime Verification

**Runtime access result:** No authenticated or otherwise authorized app session was available to the preview browser. No account was created, no authentication behavior was changed, and no access control was bypassed. The existing access paths were inspected: Clerk identity plus the normal Subscriber relationship guard for `/chat/emma`, and the development-only, account-link-authorized Creator preview guard for beta-b. Requests without a session returned 401.

**Routes inspected:** `/chat/emma` and `/chat/beta-b?creatorPreview=1`. Both returned the shared chat page shell. The beta-b page showed its development-preview banner and preview panel, but the panel reported that controls were unavailable for this account. No preview action, chat send, or other write request was made.

**Viewports checked:** 390×844, 768×1024, and 1280×900 on the shared `/chat/emma` shell. Document widths matched the available viewport widths with no horizontal page overflow. Scene/shell widths were 390px, 717px, and 1040px respectively. The intro is hidden and the shell is full-width at 390px; the desktop intro/layout is visible at 768px and 1280px. These are unauthenticated shell measurements, not populated-thread verification.

| Runtime observation | Result |
|---|---|
| Route-to-renderer | **CONFIRMS SOURCE AUDIT** — both URLs load the same dynamic chat page shell; beta-b adds the preview-specific banner and control panel. |
| Beta-b preview controls | **CONFIRMS SOURCE AUDIT** — the banner and development panel appeared; the panel reported that controls were unavailable for this account. No control action was invoked. |
| Subscriber message rendering | **NOT OBSERVED IN EXISTING RUNTIME FIXTURE** — the history request returned 401 and no messages were available. |
| Twin message rendering | **NOT OBSERVED IN EXISTING RUNTIME FIXTURE** — the history request returned 401 and no messages were available. |
| Persisted message ordering | **NOT OBSERVED IN EXISTING RUNTIME FIXTURE** — no authenticated history was returned to compare. |
| Creator identity/avatar | **CONFIRMS SOURCE AUDIT, unauthenticated fallback only** — the visible shell used the generic “Creator” initial. The actual Creator name/avatar behavior was **NOT OBSERVED IN EXISTING RUNTIME FIXTURE**. |
| Timestamps/date markers | **CONFIRMS SOURCE AUDIT, empty-thread state only** — the existing static “A little moment, just for this conversation” label appeared. Per-message timestamps and Today/Yesterday markers were **NOT OBSERVED IN EXISTING RUNTIME FIXTURE**. |
| Composer | **CONFIRMS SOURCE AUDIT, visual shell only** — the textarea and Send button appeared as described. Sending, retry, and authenticated disabled-state behavior were not exercised. |
| Responsive shell | **CONFIRMS SOURCE AUDIT, unauthenticated shell only** — no horizontal page overflow at the three tested widths; measured widths and mobile/desktop layout changes matched the inspected CSS. |
| Voice rendering | **NOT OBSERVED IN EXISTING RUNTIME FIXTURE** — no voice-delivery message was available. |
| Protected media rendering | **NOT OBSERVED IN EXISTING RUNTIME FIXTURE** — no authorized protected-media message was available. |
| Human Takeover / Human Appearance | **NOT OBSERVED IN EXISTING RUNTIME FIXTURE** — no human-authored message or corresponding event was available. No event was created. |

**Discrepancies:** None observed in the accessible shell. The runtime observations agree with the source audit where the shell was observable. The message-level behaviors above remain unverified because the available runtime was unauthenticated; they are recorded as not observed rather than inferred.

**First implementation slice:** Unchanged. A chat-scoped CSS pass over the shared shell, message surfaces, spacing, and composer remains the smallest separable presentation-only slice. No observed runtime dependency requires including message grouping, timestamps, Human Appearance, or media in that slice. Because authenticated messages were unavailable, this recommendation has not been checked against populated message states. No migration was implemented.

**Runtime status:** Source and unauthenticated-shell observations materially agree; authenticated fixture content remains **NOT OBSERVED IN EXISTING RUNTIME FIXTURE**.