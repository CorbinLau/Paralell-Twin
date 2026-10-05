import assert from 'node:assert/strict';
import test from 'node:test';
import { getRelationshipSnapshotV1ForUser, projectSubscriberRelationshipSnapshot,
  RelationshipSnapshotAccessError, type SnapshotClient, type CreatorRelationshipSnapshotV1,
  type SubscriberRelationshipSnapshotV1 } from '../lib/relationshipSnapshot';

const at = '2026-10-05 10:00:00.123456+00';
const relationship = { id: 'r-a', creator_id: 'c-a', subscriber_id: 's-a', slug: 'creator-a',
  creator_name: 'Creator A', subscriber_name: 'Subscriber A', stage: 'Familiar', created_at: at, updated_at: at };
const memory = { id: 'continuity-a', source_message_id: 'subscriber-message', source_type: 'SUBSCRIBER_MESSAGE',
  memory_type: 'FACT', content: 'subscriber-private', confidence: '0.800', share_class: 'RELATIONSHIP_PRIVATE',
  status: 'active', due_at: null, expires_at: null, created_at: at, updated_at: at, last_referenced_at: at };
class Db implements SnapshotClient {
  calls: Array<{ sql: string; values?: unknown[] }> = [];
  released = false;
  empty = false;
  failAt = '';
  subscription: 'ACTIVE' | 'ENDED' | null = 'ACTIVE';
  async connect() { return this; }
  release() { this.released = true; }
  async query<T = Record<string, unknown>>(sql: string, values?: unknown[]) {
    this.calls.push({ sql, values });
    const kind = sql.match(/snapshot:([a-z-]+)/)?.[1];
    if (kind === this.failAt) throw new Error('read failed');
    let rows: unknown[] = [];
    if (kind === 'relationship') {
      assert.match(sql, /a\.auth_user_id = \$1/);
      const creator = sql.includes('r.creator_id = a.creator_id');
      if (creator) assert.match(sql, /r\.id = \$2/);
      else assert.match(sql, /r\.subscriber_id = a\.subscriber_id[\s\S]*c\.slug = \$2/);
      if ((creator && values?.[0] === 'creator-a' && values[1] === 'r-a') ||
          (!creator && values?.[0] === 'subscriber-a' && values[1] === 'creator-a')) rows = [relationship];
    } else if (kind === 'clock') rows = [{ at }];
    else if (kind === 'membership') {
      assert.deepEqual(values, ['c-a', 's-a']);
      if (this.subscription) rows = [{ id: 'subscription-a', status: this.subscription, started_at: at,
        ended_at: this.subscription === 'ENDED' ? at : null, updated_at: at }];
    } else if (kind) {
      const creatorScoped = ['creator-boundaries', 'presence-settings'].includes(kind);
      assert.equal(values?.[0], creatorScoped ? 'c-a' : 'r-a');
      assert.match(sql, creatorScoped ? /creator_id = \$1/ : /relationship_id = \$1/);
      if (!this.empty) {
        if (kind === 'history') rows = [5, 4, 3, 2, 1].map(n => ({ id: `m${n}`,
          sequence: `${BigInt('9007199254741000') + BigInt(n)}`, role: n % 2 ? 'subscriber' : 'creator',
          source: 'human', created_at: at, characters: n * 10 }));
        if (kind === 'authority') rows = [{ id: 'authority-a', source_message_id: 'human-message',
          content: 'creator-authority-private', authority: 'human_confirmed', review_status: 'clear',
          created_at: at, source_created_at: at }, { id: 'conflict-a', source_message_id: 'conflict-message',
          content: 'conflicting-private', authority: 'human_confirmed', review_status: 'canon_conflict',
          created_at: at, source_created_at: at }];
        if (kind === 'continuity') rows = [memory];
        if (kind === 'loops') rows = [{ ...memory, id: 'loop-a', memory_type: 'OPEN_LOOP', due_at: at }];
        if (kind === 'subscriber-boundaries') rows = [{ ...memory, id: 'boundary-a', memory_type: 'BOUNDARY' }];
        if (kind === 'presence-events') rows = [{ ...memory, id: 'presence-a', memory_type: 'PRESENCE_HISTORY', source_type: 'PRESENCE_EVENT' }];
        if (kind === 'creator-boundaries') rows = [{ id: 'canon-a', content: 'creator-private-boundary', created_at: at, updated_at: at }];
        if (kind === 'pending') rows = [{ id: 'pending-a', original_question: 'private-decision',
          status: 'drafted', draft_reply: 'private-draft', created_at: at, draft_updated_at: at }];
        if (kind === 'presence-settings') rows = [{ proactive_presence_enabled: false,
          presence_intensity: 'QUIET', timezone_name: 'Australia/Sydney', quiet_windows: [], updated_at: at }];
      }
      const requested = values?.at(-1);
      if (typeof requested === 'number') rows = rows.slice(0, requested);
    }
    return { rows: rows as T[] };
  }
}
async function creator(db = new Db(), limit = 2) {
  const result = await getRelationshipSnapshotV1ForUser(db, 'creator-a', { audience: 'creator', relationshipId: 'r-a' }, { limit });
  assert.equal(result.audience, 'creator');
  return result as CreatorRelationshipSnapshotV1;
}

test('authorized Creator resolves existing identity, stage and evidence timestamps', async () => {
  const db = new Db(); const s = await creator(db);
  assert.equal(s.relationship.id, 'r-a'); assert.equal(s.relationship.stage, 'Familiar');
  assert.equal(s.capturedAt, at); assert.equal(s.relationship.updatedAt, at);
  assert.match(db.calls[0].sql, /REPEATABLE READ READ ONLY/);
  assert.equal(db.calls.at(-1)?.sql, 'COMMIT'); assert.equal(db.released, true);
});
test('Creator and Subscriber cross-tenant and cross-role requests fail before private reads', async () => {
  for (const [user, request] of [
    ['creator-b', { audience: 'creator', relationshipId: 'r-a' }],
    ['creator-a', { audience: 'creator', relationshipId: 'r-b' }],
    ['subscriber-b', { audience: 'subscriber', creatorSlug: 'creator-a' }],
    ['subscriber-a', { audience: 'subscriber', creatorSlug: 'creator-b' }],
    ['creator-a', { audience: 'subscriber', creatorSlug: 'creator-a' }],
    ['subscriber-a', { audience: 'creator', relationshipId: 'r-a' }],
    ['unlinked', { audience: 'subscriber', creatorSlug: 'creator-a' }],
  ] as const) {
    const db = new Db();
    await assert.rejects(getRelationshipSnapshotV1ForUser(db, user, request), RelationshipSnapshotAccessError);
    assert.equal(db.calls.filter(call => /snapshot:/.test(call.sql)).length, 1);
    assert.equal(db.calls.at(-1)?.sql, 'ROLLBACK'); assert.equal(db.released, true);
  }
});
test('Subscriber-safe retrieval never loads Creator-private collections', async () => {
  const db = new Db();
  const s = await getRelationshipSnapshotV1ForUser(db, 'subscriber-a', { audience: 'subscriber', creatorSlug: 'creator-a' });
  assert.equal(s.audience, 'subscriber'); assert.equal('creatorPrivate' in s, false);
  assert.deepEqual(db.calls.filter(c => /snapshot:/.test(c.sql)).map(c => c.sql.match(/snapshot:([a-z-]+)/)?.[1]), ['relationship', 'clock', 'membership']);
  assert.doesNotMatch(JSON.stringify(s), /Subscriber A|private|Familiar|draft/);
});
test('bounded history is chronological, preserves bigint sequence and uses lookahead', async () => {
  const db = new Db(); const s = await creator(db);
  assert.deepEqual(s.creatorPrivate.history.references.map(m => m.id), ['m4', 'm5']);
  assert.deepEqual(s.creatorPrivate.history.latestSequence, { status: 'known', value: '9007199254741005' });
  assert.equal(s.creatorPrivate.history.hasMore, true);
  const call = db.calls.find(c => /snapshot:history/.test(c.sql))!;
  assert.match(call.sql, /ORDER BY message_order DESC LIMIT \$2/); assert.equal(call.values?.[1], 3);
});
test('authority memory and continuity remain separate with independent provenance', async () => {
  const db = new Db(); const p = (await creator(db)).creatorPrivate;
  assert.equal(p.authorityMemory.items[0].sourceMessageId, 'human-message');
  assert.equal(p.authorityMemory.items[1].reviewStatus, 'canon_conflict');
  assert.equal(p.subscriberContinuity.items[0].sourceType, 'SUBSCRIBER_MESSAGE');
  assert.equal(p.subscriberContinuity.items[0].confidence, .8);
  assert.doesNotMatch(JSON.stringify(p.authorityMemory), /subscriber-private/);
  assert.match(db.calls.find(c => /snapshot:authority/.test(c.sql))!.sql, /cm\.relationship_id = \$1[\s\S]*cm\.role = 'creator' AND cm\.source = 'human'/);
});
test('Open Loops, boundaries and evidence-only context retain source and due date', async () => {
  const db = new Db(); const p = (await creator(db)).creatorPrivate;
  assert.equal(p.openLoops.items[0].dueAt, at); assert.equal(p.openLoops.items[0].sourceMessageId, 'subscriber-message');
  assert.equal(p.subscriberBoundaries.items[0].id, 'boundary-a');
  assert.equal(p.creatorBoundaries.items[0].id, 'canon-a');
  assert.deepEqual(p.currentContext.memoryIds, ['continuity-a', 'loop-a']);
  assert.deepEqual(p.currentContext.authorityMemoryIds, ['authority-a']);
  assert.equal(p.currentContext.relevance, 'ACTIVE_RECENT_NOT_SEMANTICALLY_RANKED');
  for (const c of db.calls.filter(c => /snapshot:(continuity|loops|subscriber-boundaries|presence-events) /.test(c.sql))) {
    assert.match(c.sql, /status = 'active'/); assert.match(c.sql, /expires_at > transaction_timestamp/);
  }
});
test('pending human decisions preserve drafts while source-message linkage stays unknown', async () => {
  const p = (await creator()).creatorPrivate.pendingDecisions.items[0];
  assert.equal(p.id, 'pending-a'); assert.equal(p.status, 'drafted'); assert.equal(p.draft, 'private-draft');
  assert.deepEqual(p.sourceMessageId, { status: 'unknown', reason: 'NOT_REPRESENTED' });
});
test('membership ACTIVE, ENDED and absent are distinct, never assert chat access or payments', async () => {
  for (const state of ['ACTIVE', 'ENDED', null] as const) {
    const db = new Db(); db.subscription = state;
    const s = await creator(db);
    assert.equal(s.membership.status, state ?? 'NONE'); assert.equal(s.membership.entitled, state === 'ACTIVE');
    assert.deepEqual(s.membership.communicationAccess, { status: 'unknown', reason: 'NOT_REPRESENTED' });
    assert.doesNotMatch(JSON.stringify(s.membership), /price|paid|revenue/);
  }
});
test('missing evidence remains unknown; no heuristic relationship metrics are asserted', async () => {
  const db = new Db(); db.empty = true; const p = (await creator(db)).creatorPrivate;
  assert.equal(p.history.latestSequence.status, 'unknown'); assert.equal(p.presence.settings.status, 'unknown');
  assert.equal(p.activity.lastHumanCreatorAt.status, 'unknown');
  assert.equal(p.communication.averageTextCharacters.status, 'unknown');
  for (const key of ['trust', 'warmth', 'flirtation'] as const) assert.deepEqual(p.authorityConstraints[key], { status: 'unknown', reason: 'NOT_REPRESENTED' });
});
test('relationship-local communication observations never import cross-Creator priors', async () => {
  const db = new Db(); const p = (await creator(db)).creatorPrivate;
  assert.equal(p.communication.subscriberMessageCount, 1);
  assert.deepEqual(p.communication.averageTextCharacters, { status: 'known', value: 50 });
  assert.equal(p.communication.modalityPreference.status, 'unknown');
  assert.ok(db.calls.every(c => !/subscriber_interaction_fingerprints/.test(c.sql)));
});
test('Presence and activity are observations, never an attention rank or availability claim', async () => {
  const p = (await creator()).creatorPrivate;
  assert.equal(p.presence.events[0].id, 'presence-a');
  assert.equal(p.presence.settings.status, 'known');
  assert.equal(p.activity.basis, 'BOUNDED_RECENT_HISTORY');
  assert.equal(p.activity.lastTwinAt.status, 'unknown');
});
test('explicit Subscriber projection allowlists fields and does not share nested objects', async () => {
  const s = await creator();
  const safe = projectSubscriberRelationshipSnapshot(s);
  assert.deepEqual(Object.keys(safe).sort(), ['audience', 'capturedAt', 'membership', 'relationship', 'version']);
  assert.doesNotMatch(JSON.stringify(safe), /private|Subscriber A|pending-a|human-message|canon-a|Familiar/);
  safe.membership.status = 'ENDED'; assert.equal(s.membership.status, 'ACTIVE');
  assert.equal((safe as SubscriberRelationshipSnapshotV1).relationship.creatorName, 'Creator A');
});
test('all evidence collections are limited; nonfinite/invalid limits fail; high limits clamp', async () => {
  const db = new Db(); const p = (await creator(db, 10000)).creatorPrivate;
  assert.equal(p.limitPerEvidenceCollection, 50);
  for (const c of db.calls.filter(c => /snapshot:/.test(c.sql))) assert.match(c.sql, /LIMIT|transaction_timestamp/);
  for (const bad of [NaN, Infinity, 0, -1]) await assert.rejects(creator(new Db(), bad), RangeError);
});
test('failure rolls back and releases; queries never write business records or invoke generation', async () => {
  const db = new Db(); db.failAt = 'pending';
  await assert.rejects(creator(db), /read failed/);
  assert.equal(db.calls.at(-1)?.sql, 'ROLLBACK'); assert.equal(db.released, true);
  for (const c of db.calls) assert.doesNotMatch(c.sql, /\b(?:INSERT|UPDATE|DELETE|CREATE|ALTER|DROP)\b/);
});
test('empty identity and invalid target fail before any connection or reads', async () => {
  const db = new Db();
  await assert.rejects(getRelationshipSnapshotV1ForUser(db, '', { audience: 'creator', relationshipId: 'r-a' }), RelationshipSnapshotAccessError);
  await assert.rejects(getRelationshipSnapshotV1ForUser(db, 'subscriber-a', { audience: 'subscriber', creatorSlug: 'invalid slug' }), RelationshipSnapshotAccessError);
  await assert.rejects(getRelationshipSnapshotV1ForUser(db, 'subscriber-a', { audience: 'invalid', creatorSlug: 'creator-a' } as never), RelationshipSnapshotAccessError);
  assert.equal(db.calls.length, 0);
});
