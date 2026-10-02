---
name: Subscriber review session
description: The safety boundary for development-only Subscriber review on the Creator Platform.
---

A development review session may temporarily select an existing linked Subscriber fixture for a narrowly authorized operator, but it must resolve to that fixture's actual `account_links` identity before normal Subscriber authorization runs. Keep the review credential signed, short-lived, browser-bound to the operator, and unavailable outside development. Never grant chat access to `platform-dev-subscriber-*` identities or change the chat authorization predicate to accommodate them.

Treat the two `/account` checks separately. The "Subscriber B read-only preflight" in the link-provisioning panel expects the operator and Subscriber B to be unlinked before it can create a persistent link. The "Development Subscriber review" preflight expects the beta-b Creator operator and Subscriber B's existing account link to be present. A STOP from the first check is expected for review mode and must not prompt anyone to create or alter an account link.

**Why:** Free Creator Platform conversations need a legitimate Subscriber identity, while the existing isolated preview identity is intentionally not entitled to use persistent chat. Both controls appear on the same account page, so their opposite link preconditions can look contradictory unless their purpose is distinguished. Changing or merging the beta-b Creator ownership link would compromise fixture isolation.

**How to apply:** Reuse an existing Subscriber fixture and its `account_links` row; use the review-specific preflight before issuing a development-only session. Keep relationship creation unentitled, do not subscribe automatically, and leave the frozen Conversation Surface and schema unchanged. In Replit development, if a successful action is followed by a route bounce, inspect Fast Refresh logs and confirm whether `/api/chat/messages` was reached before diagnosing authorization; cold route compilation can force a full reload during client navigation.

Protected Media manual review uses a separate identity-and-relationship preflight, then issues the same signed Subscriber B review cookie and navigates to beta-b. It must not call the Mira clean-state preflight: existing Mira messages are irrelevant to protected-media authorization. Keep the original Subscriber review UI and preflight unchanged.

**Why:** The older Mira review needs a clean conversation baseline, while the media test needs only the existing linked Subscriber identity and beta-b relationship. Sharing the cookie mechanism is safe; sharing that clean-state gate blocks the unrelated test.

**How to apply:** For future media-only review entry, validate the beta-b Creator operator, Subscriber B link, and exact existing relationship without reading or changing messages. Reuse `createDevSubscriberReviewToken` and its cookie diagnostics; do not loosen `readSubscriberReviewPreflight`.

Do not assume a previously supplied “intended” Clerk user ID is the identity currently signed in to the browser. A fingerprint mismatch can mean two valid Development identities, not broken Clerk authentication.

**Why:** An earlier intended identity owned Subscriber B while the actual browser identity was unlinked; the normal duplicate-link STOP was consequently mistaken for an authentication problem.

**How to apply:** Reconcile the real `/account` fingerprint with the persistent binding first. Any explicitly approved fixture transfer must obtain its target from the authenticated request; do not infer an ID from a fingerprint or substitute a Creator review session.