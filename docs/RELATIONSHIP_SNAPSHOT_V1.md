# Relationship Snapshot V1

Review artifact based on `CorbinLau/Paralell-Twin`, branch
`codex/jume-founding-creator-pilot`, commit
`9e6fab70622e9c69e80d618f65c36170b1974382`.

## Delivery state

Three additive files are implemented in a local commit-pinned source copy.
The original GitHub branch and Replit application are unchanged. No commit,
push, deployment, production action, model call or live database operation was
performed. This package is a reviewable patch, not evidence it has been applied
to the original application. Apply only to the reviewed baseline or reconcile
any newer original working-tree changes first.

## Files

- `lib/relationshipSnapshot.ts`
- `tests/relationship-snapshot.test.ts`
- `docs/RELATIONSHIP_SNAPSHOT_V1.md`

## Exact public module contract

```ts
getRelationshipSnapshotV1ForUser(
  db: SnapshotDatabase,
  authenticatedUserId: string,
  request: SnapshotRequest,
  options?: { limit?: number },
): Promise<CreatorRelationshipSnapshotV1 | SubscriberRelationshipSnapshotV1>

type SnapshotRequest =
  | { audience: 'creator'; relationshipId: string }
  | { audience: 'subscriber'; creatorSlug: string };

type EvidenceState<T> =
  | { status: 'known'; value: T }
  | { status: 'unknown'; reason: 'NO_EVIDENCE' | 'NOT_REPRESENTED' };

projectSubscriberRelationshipSnapshot(
  snapshot: CreatorRelationshipSnapshotV1,
): SubscriberRelationshipSnapshotV1
```

`SnapshotDatabase.connect()` returns a client with generic `query()` and
`release()`. The complete exported field contracts are in the source module.
No default database binding or auth provider is imported. Future callers must
obtain the user ID from existing `currentUserId()` or another independently
authenticated server context. Never pass a browser-supplied user ID. The pure
projection is not an authorization operation; do not expose it as an endpoint.

Creator top-level fields: `version`, `audience`, `capturedAt`, `relationship`,
`membership`, `creatorPrivate`.

`creatorPrivate` fields: `history`, `authorityMemory`, `subscriberContinuity`,
`currentContext`, `openLoops`, `subscriberBoundaries`, `creatorBoundaries`,
`authorityConstraints`, `communication`, `pendingDecisions`, `presence`,
`activity`, `limitPerEvidenceCollection`.

Subscriber top-level fields: `version`, `audience`, `capturedAt`, `relationship`,
`membership`. Subscriber relationship fields are only `id`, `creatorId`,
`creatorSlug`, `creatorName`. No stage, Subscriber name, authority, continuity,
decision, draft, Canon, Presence setting or internal context is exposed.
Subscriber reads do not load Creator-private collections.

## Read semantics and reuse

- Existing account links resolve the current role and existing relationship
  primary key. Creator ownership uses relationship ID; Subscriber ownership uses
  Creator slug, matching existing `actor.ts` authorization joins without its
  Development fallback or preview path. No role/identity is created or changed.
- Existing `RelationshipStage` type is reused. Existing tables provide all
  evidence: relationships, messages, authority memories, continuity memories,
  Canon boundaries, pending replies, subscriptions and Presence settings.
- Existing high-level readers are not called because several read unbounded
  records or discard provenance, and some bind their own database connection.
  Narrow SELECT projections preserve their storage contracts without changing
  frozen helpers.
- One read-only, repeatable-read transaction; transaction timestamp labels the
  consistent observation. Failure rolls back and always releases the client.
- Default 20, maximum 50 items per collection. Collections use one lookahead row
  to indicate `hasMore`; singleton identity/membership/settings reads use LIMIT 1.
- History is reference-only, returned chronologically. Sequence remains a
  decimal string so PostgreSQL bigint is never rounded through a JS number.
- Authority requires Creator-human source messages in the same relationship.
  Canon-conflict evidence retains its review flag and is excluded from active
  context authority references. Continuity never becomes Creator authority.
- Active, unexpired continuity is split into context memories, Open Loops,
  Subscriber boundaries and Presence events. No extractor or updater runs.
- Context is an evidence-reference view of active/recent items, not semantic
  relevance ranking or a generated summary.
- Communication observations are relationship-local counts/average text length
  from the bounded history window. They do not assert preferences or import
  platform-wide fingerprints.
- ACTIVE/ENDED/NONE membership projects existing records only. It does not claim
  payment completion, Creator sentiment or communication access rights.
- Trust, warmth, flirtation, operational pause/stop lifecycle, explicit
  relationship preferences and pending source-message linkage remain unknown.
- Activity timestamps describe only the bounded recent history window. Missing
  activity in that window does not prove it never occurred.
- Creator-private evidence is not a safe generation context or an attention
  ranking. Sensitive continuity is retained only in the Creator-private view.

## Verification

Final focused snapshot tests: **15 passed / 0 failed / 0 skipped**.
Related deterministic regressions: continuity extraction **12 passed**, Subscriber
interaction fingerprint **5 passed**. Combined run: **32 passed / 0 failed**.
After the final test-only edits, snapshot tests were rerun: **15/15 passed**.
Strict focused TypeScript check: **PASS**, using repository-compatible ES2017
target, esnext libraries, bundler resolution, isolated modules and no emit.

Tests cover authorized resolution; Creator/Subscriber cross-role and cross-tenant
denials; bounded history and bigint sequences; authority/continuity separation;
Open Loops and boundaries; pending decisions; membership states; unknowns;
relationship-local observations; Presence; exact Subscriber allowlist; rollback,
release, invalid targets and absence of business writes.

Commands used with a scratch-only TypeScript 5.9.3 / tsx 4.20.6 toolchain:

```sh
node --import /tmp/jume-snapshot-check/node_modules/tsx/dist/loader.mjs --test tests/relationship-snapshot.test.ts tests/relationship-continuity.test.ts tests/subscriber-interaction-fingerprint.test.ts
/tmp/jume-snapshot-check/node_modules/.bin/tsc --noEmit --strict --skipLibCheck --target ES2017 --lib dom,dom.iterable,esnext --module esnext --moduleResolution bundler --esModuleInterop --isolatedModules --typeRoots /tmp/jume-snapshot-check/node_modules/@types lib/relationshipSnapshot.ts tests/relationship-snapshot.test.ts
```

Repository `npm ci` could not finish because its lockfile points at a
Replit-specific package mirror. The tsx CLI's IPC listener was denied here;
Node's tsx import loader worked without that listener. No lockfile or dependency
change is included in the patch.

## Limits and deferred work

Deterministic tests use a query double, not PostgreSQL/Clerk sessions. They
exercise parameter-scoped SQL and the read/projection contract, but do not prove
live schema parity, query plans, authenticated HTTP behavior or concurrent live
database behavior. Full application type/build/acceptance checks were not run.

Snapshot metadata does not serialize arbitrary continuity metadata or message
delivery payloads. Detailed Presence decision/deduplication traces and audio
provenance remain in their existing sources. No new pause/stop, preference,
decision-source or audio schema is invented. No claim of 1,000+ capacity is made.

No schema changes, live chat changes, API routes, UI, ranking, scheduling,
generation, Voice implementation, commercial changes or acceptance/freeze
decisions are included.

RELATIONSHIP_SNAPSHOT_V1_READY_FOR_REVIEW
