# Private beta gate: manual verification evidence

## 2026-09-24 — Development Clerk and unlinked chat

Source: project owner's manual browser test, reported in the project conversation.
This is reported evidence, not an agent-run HTTP test.

- The owner created and signed in with a brand-new test email through the
  **Development** Clerk email-code flow. The new account was not linked to a
  Creator or Subscriber. **Finding:** public email registration is currently
  possible in Development; the Clerk registration gate is **VERIFIED OPEN** for
  that method and environment.
- While signed in as that unlinked user, the owner selected **View prototype
  chat**. The chat shell rendered, but persisted conversation data did not load,
  the composer was disabled, and the UI displayed:
  “Conversation could not be loaded. Please try again.”
- No Emma/Alex persisted conversation was exposed in that observed path. This
  supports the unlinked-account authorization gate for this one browser flow.
  It does **not** establish that every protected Creator/Subscriber route has
  been tested with a real signed-in unlinked account.

The overall **Private Beta Security Gate remains NOT CLOSED**. This observation
does not verify social provider settings, other environments, linked Creator or
Subscriber isolation, or authenticated concurrent-generation behavior.

## 2026-09-24 — Linked Subscriber isolation matrix

### Browser-observed evidence (project owner report)

The owner reported testing the linked Subscriber accounts in Safari:

| Signed-in account | Requested chat | Browser observation |
| --- | --- | --- |
| Subscriber A | `beta-a` | Allowed; only Copper / Creator A / Subscriber A fixture data appeared. |
| Subscriber A | `beta-b` | Blocked; the page shell rendered, conversation loading failed, and no Indigo / Subscriber B data appeared. |
| Subscriber B | `beta-b` | Allowed; only Indigo / Creator B / Subscriber B fixture data appeared. |
| Subscriber B | `beta-a` | Blocked; the page shell rendered, conversation loading failed, and no Copper / Subscriber A data appeared. |

These four observations are owner-reported browser evidence, not independently
captured browser response bodies.

### Server log and code-path evidence

- An earlier captured Development workflow log for Subscriber A recorded
  `GET /api/chat/messages?relationship=beta-a` as **200** and
  `GET /api/chat/messages?relationship=beta-b` as **404**.
- API statuses for the latest Subscriber B → `beta-b` and Subscriber B →
  `beta-a` requests were **not available in the retained workflow logs**.
  The latest captured workflow output was a failed server start (`EADDRINUSE`),
  not those chat requests.
- The messages route calls `requireSubscriberRelationship(slug)` before it
  queries messages, creator canon, or personas. That resolver joins the current
  authenticated identity through `account_links.subscriber_id` to the
  relationship and requires the requested creator slug to match. If there is no
  authorized row, it returns the not-found access error before any conversation
  data query. Thus the denied cross-subscriber path returns an error, not the
  other subscriber's conversation data.
- Chat request logs do not include the authenticated identity fingerprint.
  Attribution of the request lines to the reported Safari account therefore
  relies on the owner's session report plus the account-link state below.

### Read-only database/account-link verification

The Development `account_links` snapshot contained exactly four rows. Each
sanitized fingerprint was paired with exactly its intended role and fixture:

| Identity fingerprint | Role | Linked fixture |
| --- | --- | --- |
| `8b5140631824660a` | Creator | `beta-fixture-creator-a` |
| `547db132f1950e29` | Creator | `beta-fixture-creator-b` |
| `198600f833199d47` | Subscriber | `beta-fixture-subscriber-a` |
| `7680fd4990b10c0a` | Subscriber | `beta-fixture-subscriber-b` |

Each intended fixture had exactly one link; there were no additional or
cross-role/cross-fixture rows. The table's check constraint requires exactly
one of `creator_id` or `subscriber_id`, and its primary/unique constraints
prevent duplicate identity, Creator, or Subscriber links.

The relationship mapping was also read-only verified:

- `beta-fixture-relationship-a` → `beta-a` → `beta-fixture-subscriber-a`
- `beta-fixture-relationship-b` → `beta-b` → `beta-fixture-subscriber-b`

### Gate status and remaining tests

The four-way linked Subscriber browser matrix is **VERIFIED BY OWNER REPORT**;
account-link cardinality, role exclusivity, and fixture mapping are **VERIFIED
BY READ-ONLY DATABASE QUERY**. Subscriber A's captured API outcomes are
**SERVER-LOG VERIFIED**. Subscriber B's reported outcomes do not have
corresponding API status lines in the retained logs.

The overall **Private Beta Security Gate remains NOT CLOSED**. Still untested
or not independently verified:

- Subscriber B's request-specific API statuses and response bodies from retained
  server/browser network logs.
- Creator A/B cross-account isolation and direct API mutation/send paths across
  account boundaries.
- Comprehensive authorization coverage for every protected route and data
  surface, including a real signed-in unlinked account across those routes.
- Authentication/provider settings outside the tested Development email-code
  flow and behavior in other deployment environments.
- Authenticated concurrent-generation behavior.
- Development email registration remains **VERIFIED OPEN** from the earlier
  observation; its production readiness or intended gate policy has not been
  verified here.