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

### Status at initial Subscriber matrix review

At this point in the evidence record, Creator isolation, cross-owner write paths,
and unlinked-user coverage still needed a final pass. Subscriber B's reported
browser outcomes had no matching request-specific API status lines in retained
logs. The owner has since accepted the four-way browser matrix as sufficient
Development evidence; those B request logs were not recreated. See the scoped
closure pass below.

## 2026-09-25 — Final Development MVP security-gate pass

**Scope:** the four requested authorization boundaries only. The Subscriber A/B
browser matrix above is accepted as Development evidence. This pass did not
change production authorization behavior, account links, live fixtures, Clerk
settings, or deployment configuration.

### Results

1. **Creator A/B cross-account access — PASS**
   - `npm test` passed all 6 tests, with 0 failures and 0 skipped tests. The
     database-backed tenant-isolation test ran.
   - The tenant test now exercises both directions: Creator A and Creator B
     resolve to their own creator IDs; cross-owner Canon add/update attempts,
     Persona listings, pending-reply listings/drafts/sends, and relationship
     message reads are isolated.
   - A separate read-only check of the existing Development account links
     resolved Creator A (`8b5140631824660a`) only to
     `beta-fixture-creator-a` and Creator B (`547db132f1950e29`) only to
     `beta-fixture-creator-b`. Each existing Creator fixture has one Canon item,
     one Persona, and one relationship; neither currently has pending replies.
   - Protected Creator APIs derive `creatorId` from `requireCreator()`. They do
     not accept a client-supplied creator ID as the authority for data access.

2. **Subscriber chat POST/send relationship authorization — PASS**
   - The database-backed test rejects cross-subscriber relationship resolution
     for A→B and B→A.
   - Read-only checks against the existing Development links confirmed
     Subscriber A (`198600f833199d47`) resolves to
     `beta-fixture-relationship-a` for `beta-a` and is denied `beta-b`;
     Subscriber B (`7680fd4990b10c0a`) resolves to
     `beta-fixture-relationship-b` for `beta-b` and is denied `beta-a`.
   - `POST /api/chat` authenticates, resolves the requested relationship, and
     returns an authorization error before reaching chat persistence when the
     relationship is not owned by the signed-in Subscriber. Subsequent chat
     reads and writes use the server-resolved relationship ID. The pending-reply
     send path similarly begins with a Creator-scoped locked lookup.

3. **Core protected Creator APIs — PASS**
   - Canon GET/PUT/POST and item PATCH, Persona GET/PATCH, and pending-reply
     GET/PATCH/send routes all call `requireCreator()` before invoking their
     data helpers.
   - Canon and Persona reads/writes are scoped by the resolved creator ID.
     Pending replies and their relationship data are scoped through the owning
     Creator's relationships. The database-backed tests exercise cross-owner
     Canon, Persona, pending-reply, and relationship-message isolation in both
     directions.
   - The existing Creator A/B fixtures each returned only their own Canon,
     Persona, and relationship counts in the read-only check above.

4. **Unlinked authenticated identity — PASS**
   - The database-backed suite passes a non-empty unlinked identity through the
     Creator and Subscriber authorization resolvers: Creator access is denied
     with 403, and both Subscriber relationship lookups are denied with 404.
   - The earlier owner-reported signed-in, unlinked browser test remains
     evidence for the chat UI path. This pass did not create another Clerk
     account or repeat browser testing.

### Residual risks and deferred work

- The latest Subscriber B request-specific API statuses and response bodies are
  still absent from retained logs. Per the owner's direction, this is not a
  blocker and those requests were not recreated.
- The chat POST denial was verified by the database-backed relationship
  resolver test and the route's early-return code path, not by a new HTTP request
  carrying a live Clerk session. This remains a route-level test-depth gap, not
  an observed cross-subscriber write.
- `sendPendingHumanReply` performs a Creator-scoped locked lookup before writing;
  its final update does not repeat the Creator predicate. No cross-owner path
  was observed in the transaction flow, but repeating the ownership predicate
  would provide defense in depth.
- `/creator/brain` is a public local simulator that renders hard-coded Emma/Alex
  sample state. The audited page does not load live Creator tenant data; its
  Development pending-replies request uses the protected API. Confirm the
  sample text is appropriate for anonymous display before broader release.
- Development email registration remains **VERIFIED OPEN** from the earlier
  observation. This pass closes the current MVP account-isolation scope; it
  does not decide the intended Development signup policy.
- Post-MVP/private-beta hardening, not covered by this gate: production
  provider/environment configuration, authenticated concurrent-generation
  hardening, payments, deployment hardening, and general penetration testing.

The database-backed test's temporary `test-*` records were cleaned up; a
read-only post-test check found zero remaining test Creators, Subscribers, or
relationships.

**Development Private Beta Security Gate: CLOSED for the current MVP
authorization/isolation scope above.** This is not a production-readiness or
general security audit sign-off.

**Checkpoint:** Replit's documented checkpoint flow is automatic; no
agent-accessible action to name or freeze a checkpoint on demand was available,
and no checkpoint identifier was exposed in this session.