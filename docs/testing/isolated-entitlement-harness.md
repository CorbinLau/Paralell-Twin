# Isolated synthetic entitlement integration

This is PostgreSQL **integration coverage**, not authenticated browser/HTTP E2E.
It uses the same protected-media lookup/actor queries, access policy, Development
review subscription INSERT/ENDED UPDATE, history query, persisted replay query,
and historical reauthorization projections as the application. Query-only
connection injection does not alter authentication, user identity or entitlement.

## Safe execution

Run in the Development workspace only:

```sh
ENTITLEMENT_ISOLATED_DB_TEST=1 npx tsx --test \
  tests/isolated-entitlement-integration.test.ts \
  tests/isolated-entitlement-safety.test.ts \
  tests/subscriber-b-reassignment.test.ts \
  tests/subscriber-b-reassignment-transaction.test.ts
```

The opt-in also requires the Development domain and refuses production/published
runtime signals. It does not use `REPLIT_ENVIRONMENT` to identify a deployment.
The reassignment transaction tests use the same guard and a separate pool;
they never run merely because `DATABASE_URL` is present.

The test connects through the existing Development PostgreSQL configuration,
but **never uses its public application tables or existing records**:

- Independent pool; one scenario connection, not the application's global pool.
- `search_path=pg_temp`; session-local temporary tables use explicit definitions,
  never `LIKE public.*`, migrations, schema copies or seeds.
- Every fixture table is verified against `pg_my_temp_schema()` before inserts.
- A second connection proves these tables cannot be resolved by another session,
  so a PUBLISHED test profile cannot enter the application's discovery.
- The query guard accepts only supported DML on the nine verified temp tables.
  It rejects explicit schema references, unapproved functions, multi-statements,
  comments, transaction control, DDL, TABLE shorthand, set operations and
  unsupported USING forms from production-query callers.
- Brand-new run/row IDs and synthetic identity context; no real Clerk identity,
  session cookie, token or authentication override.
- Scenario writes are inside a rollback-only transaction. Cleanup checks zero
  rows, drops the temp tables, verifies original table OIDs are gone and discards
  both sessions. Failure-path cleanup is also exercised; cleanup failures fail
  the test rather than report success.

Temporary test-table definitions do not modify the persistent product schema.
No product schema/dependency/secret changes or Production access are needed.

## Media provenance and cleanup

`tests/support/syntheticEntitlementMedia.ts` constructs a valid 2x2 RGBA PNG
using constant checkerboard pixels, programmatic PNG chunks/CRC32 and Node zlib.
There are no people, uploads, external assets or existing media.

Pinned SHA-256:
`9d42104d76b578ee0d969e71a1546fde536e156905ec6110450f6c626278de78`

The safety test checks repeatability, checksum, fresh-buffer ownership and the
production MIME/signature validator. Bytes remain in a scenario-local memory
map, cleared and checked in `finally`. There are no disk or App Storage objects
to delete. Storage-provider streaming is **not** covered.

## Coverage and explicit gaps

- Published SUBSCRIBER content: absent entitlement denies; ACTIVE allows;
  guarded ENDED transition denies while both publication gates stay open.
- Actual history/replay SQL: ACTIVE retains `mediaId`; ENDED redacts it.
  Stored payload/text/message IDs remain unchanged; read-path SQL is SELECT-only.
- SPECIFIC_RELATIONSHIP: exact target/ACTIVE allows; wrong synthetic target
  denies and redacts; exact target/ENDED denies.
- Anonymous/unlinked subjects deny. Publication-gate controls are separate.
- No model, budget, memory, Presence or commercial-event path runs.
- **Reaction E2E: BLOCKED / NOT RUN.** No isolated reaction table is provisioned.
  The harness never creates/migrates it or falls back to a shared table.
- **Browser/HTTP authentication E2E: NOT RUN.** There is no fake signed-in
  session. Real authentication and HTTP stream/status verification require a
  separately authorized, nonpublic, fully isolated review environment.

## Full-suite audit

Some pre-existing DB tests use normal application tables when `DATABASE_URL`
exists. Do not run those against shared Development merely to obtain a green
suite. Run the isolated focused file above with its opt-in, then the full
non-DB suite with DB bindings removed for that process:

```sh
env -u DATABASE_URL -u PGHOST -u PGPORT -u PGUSER -u PGPASSWORD -u PGDATABASE \
  -u ENTITLEMENT_ISOLATED_DB_TEST npm test
npx tsc --noEmit --incremental false
git diff --check
```

Report legacy database skips and explicit E2E gaps, not a full database/browser
pass. Never change the database URL to a Production connection for these tests.