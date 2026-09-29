# Database and account linking

This application uses Replit-managed PostgreSQL. `schema.sql` is the development
schema source of truth; apply it only to the development database. Do not run DDL
from HTTP handlers, at startup, or during a build. Publishing handles the managed
production schema diff.

Creator Platform Foundation v0.1, Creator Promotions v0.1, Creator Gift Menu
v0.1, Gift Economy v0.1.1, and Subscriber-scoped Gift idempotency are additive
extensions. Their Development DDL is recorded in numbered
migrations under `migrations/`. Do not replay the legacy full schema against an
existing database. Production schema changes are applied through the normal
Publish diff, not by running these Development migrations against Production.

Gift menus are Creator-scoped. Creators without saved menu rows use the Coffee
($5) and Flowers ($10) defaults; saved menu items are not seeded automatically.
Gift menu configuration is separate from Treats, Offers, and relationship
sentiment. Gift Economy v0.1.1 adds optional normalized context tags to Creator
menu items and snapshots event context when a Gift is sent. Context tags are
private Creator metadata; they do not drive automatic recommendations.
Migration `008_gift_idempotency.sql` adds a nullable historical key and enforces
at most one Gift effect for the same Subscriber and non-null Gift idempotency
key. New Gift writes require a client-generated UUID; historical rows remain
valid with a null key.

Migration `009_creator_smart_media_library.sql` adds pilot-only theme, access-mode,
optional PPV price, and routing-readiness metadata to existing Creator content.
It also permits signature-validated MP4 and WebM originals in the existing
private protected-media table. Routing readiness is inventory metadata only; it
does not deliver media, create an entitlement, charge a Subscriber, or implement
Content Routing.

`creators`, `subscribers`, and `relationships` remain separate business records.
`account_links` connects a verified Clerk user ID to **one** existing Creator or
Subscriber record. There is no application-level self-claim by email or "first
person to sign in becomes Emma" behavior. Development Clerk currently permits
public email-code registration (see `docs/PRIVATE_BETA_GATE_EVIDENCE.md`), but
an unlinked signed-in user cannot read or edit private data.

The existing Emma/Alex records are preserved. For a fresh development database,
run `npx tsx scripts/seed-prototype.ts` explicitly to initialize the test
relationship, Canon and Personas. To link test accounts, sign in at `/sign-in`,
read each account's own Clerk user ID at `/account`, **verify the intended account
owner independently**, and run:

```
npx tsx scripts/link-account.ts user_VERIFIED_ID creator creator-emma
npx tsx scripts/link-account.ts user_VERIFIED_ID subscriber subscriber-alex
```

Use a different verified user ID for each role. This script does not create
accounts or override existing links. Production requires its own verified
identity-linking operation through the supported production-data process;
never copy development account IDs to production, as Clerk environments are
isolated.
For a new Creator, insert a unique, URL-safe `creators.slug`; subscribers can
have their own relationship with that Creator. The chat path is `/chat/<slug>`,
but the slug alone never grants access.

Founding Creator applications are saved against the signed-in Clerk user. An
application does not create or claim a Creator record; identity verification
and the existing operator-controlled account-link step remain required before
Creator editing is enabled.

Creator Platform content can retain legacy sample/reference media. New private
Creator photo uploads use the additive Development migrations
`006_creator_protected_media.sql` and `007_creator_content_monotonic_delete.sql`
and the configured private App Storage bucket.
Only an opaque `/api/media/{id}` app route is exposed; the object key stays
server-side, and the route checks Creator ownership or the content audience
before streaming. Locked profile payloads omit the media route. Existing sample
artwork remains directly public and is not a protected original.

Development review samples are kept separate under
`development-fixtures/creator-platform-review.sql`. They use new synthetic
Creator IDs, contain abstract sample artwork rather than real Creator media,
and do not modify Emma, Alex, beta-a, beta-b, or any verified account link.

The seeded Alex shared-memory examples remain demo-only and are isolated to
the seeded relationship. New relationships do not inherit them. Human-sent
messages retain their exact content and source, and human-confirmed memories
remain scoped to their relationship.

## Four-account isolation test fixtures (development only)

Run `npx tsx scripts/seed-isolation-fixtures.ts` explicitly to prepare two
TEST-ONLY Creator/Subscriber pairs. It is repeatable, checks for conflicting
data instead of overwriting it, and does not create Clerk users or account
links. It does not touch Emma, Alex, or their relationship.

| Role | Actor ID | Creator slug | Relationship |
| --- | --- | --- | --- |
| Creator A | `beta-fixture-creator-a` | `beta-a` | `beta-fixture-relationship-a` |
| Subscriber A | `beta-fixture-subscriber-a` | `beta-a` | `beta-fixture-relationship-a` |
| Creator B | `beta-fixture-creator-b` | `beta-b` | `beta-fixture-relationship-b` |
| Subscriber B | `beta-fixture-subscriber-b` | `beta-b` | `beta-fixture-relationship-b` |

For each of four distinct TEST-ONLY Development Clerk accounts, sign in through
`/sign-in` with a separately controlled test email and complete the email-code
flow. Visit `/account` in that signed-in browser session and record its Clerk
user ID against the intended role. Use separate browser profiles or sign out
between accounts; do not reuse or link the previously tested unlinked account.
Verify each ID against the intended session before linking. **Do not run the
following commands until the operator supplies all four verified IDs:**

```
npx tsx scripts/link-account.ts user_VERIFIED_CREATOR_A creator beta-fixture-creator-a
npx tsx scripts/link-account.ts user_VERIFIED_CREATOR_B creator beta-fixture-creator-b
npx tsx scripts/link-account.ts user_VERIFIED_SUBSCRIBER_A subscriber beta-fixture-subscriber-a
npx tsx scripts/link-account.ts user_VERIFIED_SUBSCRIBER_B subscriber beta-fixture-subscriber-b
```

To undo a test link later, delete **only** that verified user ID and matching
synthetic actor ID from `account_links` in the **development** database, checking
the returned row. For example, after substituting the verified ID:

```sql
DELETE FROM account_links
WHERE auth_user_id = 'user_VERIFIED_SUBSCRIBER_A'
  AND subscriber_id = 'beta-fixture-subscriber-a'
RETURNING auth_user_id, subscriber_id;
```

For a Creator, use `creator_id` and its matching `beta-fixture-creator-*` ID.
Repeat once per linked account. Do not delete rows in `creators`, `subscribers`,
`relationships`, Canon, Personas, or `conversation_messages`; link deletion
does not cascade into those tables.
