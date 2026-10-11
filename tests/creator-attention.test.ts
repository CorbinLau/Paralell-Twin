import assert from 'node:assert/strict';
import test from 'node:test';
import { getCreatorAttentionV1ForUser } from '../lib/creatorAttention';
import { RelationshipSnapshotAccessError, type SnapshotClient } from '../lib/relationshipSnapshot';

const at = '2026-10-05 10:00:00.123456+00';
const memory = { id: 'moment', source_message_id: 'message', source_type: 'SUBSCRIBER_MESSAGE',
  memory_type: 'SHARED_MOMENT', content: 'Subscriber said they got a job.', confidence: '0.900',
  share_class: 'RELATIONSHIP_PRIVATE', status: 'active', due_at: null as string | null, expires_at: null,
  created_at: at, updated_at: at, last_referenced_at: at };
class Db {
  calls: Array<{ sql: string; values?: unknown[] }> = [];
  releases = 0;
  ids = ['r-a', 'r-b', 'r-c', 'r-x'];
  presence = [{ ...memory, id: 'presence', memory_type: 'PRESENCE_HISTORY', source_type: 'PRESENCE_EVENT' }];
  moments = [{ ...memory }];
  loops = [{ ...memory, id: 'loop', memory_type: 'OPEN_LOOP', content: 'Follow up on interview.' }];
  decisions = [{ id: 'decision', original_question: 'Does the Creator agree?', status: 'pending',
    draft_reply: null, created_at: at, draft_updated_at: null }];
  history = [{ id: 'message', sequence: '1', role: 'subscriber', source: 'human', created_at: at, characters: 20 }];
  membership = 'ACTIVE';
  failSnapshot = false;
  async connect(): Promise<SnapshotClient> {
    return { query: <T = Record<string, unknown>>(sql: string, values?: unknown[]) => this.query<T>(sql, values),
      release: () => { this.releases++; } };
  }
  async query<T>(sql: string, values?: unknown[]): Promise<{ rows: T[] }> {
    this.calls.push({ sql, values });
    assert.doesNotMatch(sql, /INSERT|UPDATE|DELETE|ALTER|CREATE/);
    const kind = sql.match(/(?:attention|snapshot):([a-z-]+)/)?.[1];
    let rows: unknown[] = [];
    if (kind === 'creator') {
      assert.match(sql, /a\.auth_user_id = \$1/);
      if (values?.[0] === 'creator-a') rows = [{ creator_id: 'c-a' }];
      if (values?.[0] === 'creator-b') rows = [{ creator_id: 'c-b' }];
    } else if (kind === 'relationships') {
      assert.match(sql, /creator_id = \$1[\s\S]*id::text COLLATE "C" > \$2[\s\S]*ORDER BY id::text COLLATE "C" ASC LIMIT \$3/);
      assert.ok(['c-a', 'c-b'].includes(String(values?.[0])));
      rows = this.ids.filter(id => (id === 'r-x' ? 'c-b' : 'c-a') === values?.[0] && id > String(values?.[1])).map(id => ({ id })).slice(0, Number(values?.[2]));
    } else if (kind === 'relationship') {
      assert.match(sql, /r.creator_id = a.creator_id/);
      assert.match(sql, /a.auth_user_id = \$1 AND r.id = \$2/);
      const authorized = values?.[1] === 'r-x' ? values[0] === 'creator-b' : values?.[0] === 'creator-a';
      if (!this.failSnapshot && authorized && this.ids.includes(String(values?.[1]))) {
        rows = [{ id: values?.[1], creator_id: values?.[0] === 'creator-a' ? 'c-a' : 'c-b', subscriber_id: `s-${values?.[1]}`, slug: 'creator-a',
          creator_name: 'Creator', subscriber_name: 'Subscriber', stage: 'Familiar', created_at: at, updated_at: at }];
      }
    } else if (kind === 'clock') rows = [{ at }];
    else if (kind === 'membership') rows = [{ id: 'subscription', status: this.membership, started_at: at, ended_at: null, updated_at: at }];
    else if (['history', 'continuity', 'loops', 'pending', 'presence-events'].includes(kind ?? '')) {
      assert.equal(values?.[0], this.ids.find(id => id === values?.[0]));
      assert.match(sql, /relationship_id = \$1[\s\S]*LIMIT/);
      rows = kind === 'history' ? this.history : kind === 'continuity' ? this.moments : kind === 'loops' ? this.loops : kind === 'presence-events' ? this.presence : this.decisions;
      rows = rows.slice(0, Number(values?.at(-1)));
    }
    return { rows: rows as T[] };
  }
}
const get = (db = new Db(), options = {}) => getCreatorAttentionV1ForUser(db, 'creator-a', options);

test('Creator-only authority isolates tenants and denies Subscriber/unlinked/blank users', async () => {
  for (const user of ['creator-unlinked', 'subscriber-a', 'unlinked', '']) {
    const db = new Db();
    await assert.rejects(getCreatorAttentionV1ForUser(db, user), RelationshipSnapshotAccessError);
    assert.equal(db.calls.some(call => /attention:relationships|snapshot:/.test(call.sql)), false);
  }
  const db = new Db(); const result = await get(db);
  assert.equal(result.audience, 'creator'); assert.equal(result.creatorId, 'c-a');
  assert.ok(result.items.every(item => item.relationship.creatorId === 'c-a'));
  assert.equal(db.releases, 4);
  const other = await getCreatorAttentionV1ForUser(new Db(), 'creator-b');
  assert.deepEqual(other.relationships.map(r => r.relationshipId), ['r-x']);
  assert.ok(other.items.every(item => item.relationship.creatorId === 'c-b'));
  assert.ok(result.items.every(item => item.relationship.id !== 'r-x'));
  assert.deepEqual(result.relationships[0].presenceEvidenceIds, ['presence']);
});
test('Snapshot reauthorizes each relationship and fails closed on changed ownership', async () => {
  const db = new Db(); db.failSnapshot = true;
  await assert.rejects(get(db), RelationshipSnapshotAccessError);
  assert.equal(db.calls.at(-1)?.sql, 'ROLLBACK'); assert.equal(db.releases, 2);
});
test('Decision Required preserves typed reason, existing key and unknown source evidence', async () => {
  const result = await get(); const item = result.items.find(item => item.kind === 'DECISION_REQUIRED')!;
  assert.deepEqual(item.reason, { kind: 'DECISION_REQUIRED', code: 'PENDING_HUMAN_REPLY', status: 'pending' });
  assert.equal(item.evidence.table, 'pending_human_replies'); assert.equal(item.evidence.id, 'decision');
  assert.deepEqual(item.evidence.sourceMessageId, { status: 'unknown', reason: 'NOT_REPRESENTED' });
  assert.equal(item.snapshotCapturedAt, at); assert.equal(item.evidence.createdAt, at);
  assert.equal('draft' in item, false);
  const db = new Db(); db.decisions[0].status = 'drafted';
  assert.equal((await get(db)).items[0].reason.kind, 'DECISION_REQUIRED');
  assert.deepEqual((await get(db)).items[0].reason, { kind: 'DECISION_REQUIRED', code: 'PENDING_HUMAN_REPLY', status: 'drafted' });
});
test('Open Loop preserves provenance and explicit unknown due date', async () => {
  const result = await get(); const item = result.items.find(item => item.kind === 'OPEN_LOOP')!;
  assert.deepEqual(item.reason, { kind: 'OPEN_LOOP', code: 'ACTIVE_OPEN_LOOP', dueAt: { status: 'unknown', reason: 'NO_EVIDENCE' } });
  assert.deepEqual(item.evidence.sourceMessageId, { status: 'known', value: 'message' });
  assert.deepEqual(item.evidence.updatedAt, { status: 'known', value: at });
  const db = new Db(); db.loops[0].due_at = at;
  assert.deepEqual((await get(db)).items.find(i => i.kind === 'OPEN_LOOP')?.reason,
    { kind: 'OPEN_LOOP', code: 'ACTIVE_OPEN_LOOP', dueAt: { status: 'known', value: at } });
});
test('Personal Moment allowlist covers only recorded explicit milestones', async () => {
  for (const [content, milestone] of [
    ['Subscriber said they got a job.', 'JOB'], ['Subscriber said they got an offer.', 'OFFER'],
    ['Subscriber said they got a promotion.', 'PROMOTION'], ['Subscriber said they passed an exam or test.', 'EXAM_OR_TEST'],
    ['Subscriber said they finished a course or degree.', 'COURSE_OR_DEGREE'],
  ]) {
    const db = new Db(); db.moments[0].content = content;
    const item = (await get(db)).items.find(i => i.kind === 'PERSONAL_MOMENT')!;
    assert.deepEqual(item.reason, { kind: 'PERSONAL_MOMENT', code: 'RECORDED_SUBSCRIBER_MILESTONE', milestone });
    assert.equal(item.evidence.table, 'relationship_continuity_memories');
    assert.deepEqual(item.evidence.sourceType, { status: 'known', value: 'SUBSCRIBER_MESSAGE' });
  }
});
test('Personal Moment rejects inferred emotions, gifts, unknown vocabulary and weak/absent provenance', async () => {
  for (const patch of [
    { content: 'Subscriber feels lonely.' }, { content: 'Subscriber bought a gift.' }, { content: 'Subscriber is attached.' },
    { content: 'toString' }, { memory_type: 'FACT' }, { source_type: 'PRESENCE_EVENT' },
    { share_class: 'PLATFORM_PRIVATE' }, { source_message_id: '' }, { confidence: '0.899' },
    { confidence: 'NaN' }, { confidence: '1.1' },
  ]) {
    const db = new Db(); db.moments = [{ ...memory, ...patch }];
    assert.equal((await get(db)).items.some(i => i.kind === 'PERSONAL_MOMENT'), false);
  }
  for (const patch of [{ role: 'creator' }, { source: 'twin' }, { id: 'another-message' }]) {
    const db = new Db(); db.history = [{ ...db.history[0], ...patch }];
    assert.equal((await get(db)).items.some(i => i.kind === 'PERSONAL_MOMENT'), false);
  }
});
test('Bounds use lookahead, expose evidence truncation and never truncate items silently', async () => {
  const db = new Db(); db.decisions = [1, 2, 3].map(i => ({ ...db.decisions[0], id: `d-${i}` }));
  db.moments = [1, 2, 3].map(i => ({ ...memory, id: `m-${i}` }));
  db.loops = [1, 2, 3].map(i => ({ ...db.loops[0], id: `l-${i}` }));
  const result = await get(db, { relationshipLimit: 1, evidenceLimit: 1 });
  assert.equal(result.items.length, 3); assert.equal(result.relationships.length, 1);
  assert.equal(result.page.hasMoreRelationships, true); assert.equal(result.page.nextRelationshipCursor, 'r-a');
  assert.deepEqual(result.relationships[0].evidenceTruncated, { decisions: true, openLoops: true, continuity: true, history: false, presence: false });
  assert.equal(db.calls.find(c => /attention:relationships/.test(c.sql))?.values?.[2], 2);
  assert.ok(db.calls.filter(c => /snapshot:(history|continuity|loops|pending)/.test(c.sql)).every(c => c.values?.at(-1) === 2));
});
test('Cursor scans relationships even with no attention; terminal cursor is null', async () => {
  const db = new Db(); db.moments = []; db.loops = []; db.decisions = [];
  const first = await get(db, { relationshipLimit: 1 }); assert.equal(first.items.length, 0);
  assert.equal(first.page.nextRelationshipCursor, 'r-a');
  const next = await get(db, { afterRelationshipId: 'r-a' });
  assert.deepEqual(next.relationships.map(r => r.relationshipId), ['r-b', 'r-c']);
  assert.equal(next.page.nextRelationshipCursor, null);
  assert.deepEqual(next.relationships[0].personalMomentEvidence, { status: 'unknown', reason: 'NO_EVIDENCE' });
  assert.deepEqual(next.relationships[0].activity.lastSubscriberAt, { status: 'known', value: at });
});
test('Ordering is deterministic identity grouping, independent of source array order', async () => {
  const db = new Db(); db.decisions = ['z', 'a'].map(id => ({ ...db.decisions[0], id }));
  const first = await get(db); db.decisions.reverse(); const second = await get(db);
  assert.deepEqual(first, second);
  assert.deepEqual(first.items.slice(0, 4).map(i => [i.kind, i.evidence.id]),
    [['DECISION_REQUIRED', 'a'], ['DECISION_REQUIRED', 'z'], ['OPEN_LOOP', 'loop'], ['PERSONAL_MOMENT', 'moment']]);
});
test('Commercial/entitlement changes have no effect on selection or ordering; no commercial fields exposed', async () => {
  const db = new Db(); const first = await get(db); db.membership = 'ENDED';
  Object.assign(db.moments[0], { spend: 999999, gifts: 100, vulnerability: 1, intimacy: 1 });
  const second = await get(db); assert.deepEqual(first, second);
  assert.doesNotMatch(JSON.stringify(second), /membership|entitled|subscription|spend|gifts|intimacy|vulnerability/);
  assert.ok(db.calls.every(c => !/gifts|purchases|payments|fingerprint/.test(c.sql)));
});
test('Unknown activity remains unknown and private output has no Subscriber projection', async () => {
  const db = new Db(); db.history = [];
  const result = await get(db);
  assert.deepEqual(result.relationships[0].activity.lastSubscriberAt, { status: 'unknown', reason: 'NO_EVIDENCE' });
  assert.equal(result.items.some(i => i.kind === 'PERSONAL_MOMENT'), false);
  assert.equal(result.audience, 'creator');
});
test('Limits reject invalid values and clamp caps before bounded reads', async () => {
  for (const value of [0, -1, 1.5, NaN, Infinity]) {
    await assert.rejects(get(new Db(), { relationshipLimit: value }), RangeError);
    await assert.rejects(get(new Db(), { evidenceLimit: value }), RangeError);
  }
  const result = await get(new Db(), { relationshipLimit: 100, evidenceLimit: 100 });
  assert.equal(result.page.relationshipLimit, 10); assert.equal(result.page.evidenceLimit, 50);
  await assert.rejects(get(new Db(), { afterRelationshipId: 'x'.repeat(201) }), RangeError);
});
