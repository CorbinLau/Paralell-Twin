---
name: Subscriber review session
description: The safety boundary for development-only Subscriber review on the Creator Platform.
---

A development review session may temporarily select an existing linked Subscriber fixture for a narrowly authorized operator, but it must resolve to that fixture's actual `account_links` identity before normal Subscriber authorization runs. Keep the review credential signed, short-lived, browser-bound to the operator, and unavailable outside development. Never grant chat access to `platform-dev-subscriber-*` identities or change the chat authorization predicate to accommodate them.

Treat the two `/account` checks separately. The "Subscriber B read-only preflight" in the link-provisioning panel expects the operator and Subscriber B to be unlinked before it can create a persistent link. The "Development Subscriber review" preflight expects the beta-b Creator operator and Subscriber B's existing account link to be present. A STOP from the first check is expected for review mode and must not prompt anyone to create or alter an account link.

**Why:** Free Creator Platform conversations need a legitimate Subscriber identity, while the existing isolated preview identity is intentionally not entitled to use persistent chat. Both controls appear on the same account page, so their opposite link preconditions can look contradictory unless their purpose is distinguished. Changing or merging the beta-b Creator ownership link would compromise fixture isolation.

**How to apply:** Reuse an existing Subscriber fixture and its `account_links` row; use the review-specific preflight before issuing a development-only session. Keep relationship creation unentitled, do not subscribe automatically, and leave the frozen Conversation Surface and schema unchanged. In Replit development, if a successful action is followed by a route bounce, inspect Fast Refresh logs and confirm whether `/api/chat/messages` was reached before diagnosing authorization; cold route compilation can force a full reload during client navigation.