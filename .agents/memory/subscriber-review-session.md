---
name: Subscriber review session
description: The safety boundary for development-only Subscriber review on the Creator Platform.
---

A development review session may temporarily select an existing linked Subscriber fixture for a narrowly authorized operator, but it must resolve to that fixture's actual `account_links` identity before normal Subscriber authorization runs. Keep the review credential signed, short-lived, browser-bound to the operator, and unavailable outside development. Never grant chat access to `platform-dev-subscriber-*` identities or change the chat authorization predicate to accommodate them.

**Why:** Free Creator Platform conversations need a legitimate Subscriber identity, while the existing isolated preview identity is intentionally not entitled to use persistent chat. Changing or merging the beta-b Creator ownership link would compromise fixture isolation.

**How to apply:** Reuse an existing Subscriber fixture and its `account_links` row; verify the operator and fixture link before issuing a development-only review session. Keep relationship creation unentitled, do not subscribe automatically, and leave the frozen Conversation Surface and schema unchanged.