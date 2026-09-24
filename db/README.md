# Database and account linking

This application uses Replit-managed PostgreSQL. `schema.sql` is the development
schema source of truth; apply it only to the development database. Do not run DDL
from HTTP handlers, at startup, or during a build. Publishing handles the managed
production schema diff.

`creators`, `subscribers`, and `relationships` remain separate business records.
`account_links` connects a verified Clerk user ID to **one** existing Creator or
Subscriber record. There is no public registration, automatic claim by email,
or "first person to sign in becomes Emma" behavior. An unlinked signed-in user
cannot read or edit private data.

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

The seeded Alex shared-memory examples remain demo-only and are isolated to
the seeded relationship. New relationships do not inherit them. Human-sent
messages retain their exact content and source, and human-confirmed memories
remain scoped to their relationship.