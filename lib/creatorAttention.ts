import { getRelationshipSnapshotV1ForUser, RelationshipSnapshotAccessError,
  type SnapshotDatabase, type CreatorRelationshipSnapshotV1, type EvidenceState,
  type ContinuityEvidence } from './relationshipSnapshot';

export type AttentionKind = 'DECISION_REQUIRED' | 'OPEN_LOOP' | 'PERSONAL_MOMENT';
export type Milestone = 'JOB' | 'OFFER' | 'PROMOTION' | 'EXAM_OR_TEST' | 'COURSE_OR_DEGREE';
export type AttentionReason =
  | { kind: 'DECISION_REQUIRED'; code: 'PENDING_HUMAN_REPLY'; status: 'pending' | 'drafted' }
  | { kind: 'OPEN_LOOP'; code: 'ACTIVE_OPEN_LOOP'; dueAt: EvidenceState<string> }
  | { kind: 'PERSONAL_MOMENT'; code: 'RECORDED_SUBSCRIBER_MILESTONE'; milestone: Milestone };
export type AttentionEvidence = {
  table: 'pending_human_replies' | 'relationship_continuity_memories';
  id: string; sourceMessageId: EvidenceState<string>;
  sourceType: EvidenceState<string>; createdAt: string; updatedAt: EvidenceState<string>;
};
export type CreatorAttentionItemV1 = {
  id: string; relationship: CreatorRelationshipSnapshotV1['relationship'];
  kind: AttentionKind; reason: AttentionReason; summary: string;
  snapshotCapturedAt: string; evidence: AttentionEvidence;
};
export type CreatorAttentionV1 = {
  version: 'CREATOR_ATTENTION_V1'; audience: 'creator'; creatorId: string;
  items: CreatorAttentionItemV1[];
  order: 'RELATIONSHIP_ID_ASC_KIND_ASC_EVIDENCE_ID_ASC';
  page: { relationshipLimit: number; evidenceLimit: number; hasMoreRelationships: boolean;
    nextRelationshipCursor: string | null; consistency: 'PER_RELATIONSHIP_SNAPSHOT' };
  relationships: Array<{
    relationshipId: string; snapshotCapturedAt: string;
    activity: CreatorRelationshipSnapshotV1['creatorPrivate']['activity'];
    presenceEvidenceIds: string[];
    evidenceTruncated: { decisions: boolean; openLoops: boolean; continuity: boolean; history: boolean; presence: boolean };
    personalMomentEvidence: EvidenceState<'ELIGIBLE_RECORDS_OBSERVED'>;
  }>;
};
const unknown = <T>(reason: 'NO_EVIDENCE' | 'NOT_REPRESENTED' = 'NO_EVIDENCE'): EvidenceState<T> => ({ status: 'unknown', reason });
const known = <T>(value: T): EvidenceState<T> => ({ status: 'known', value });
const milestones: Readonly<Record<string, Milestone>> = {
  'Subscriber said they got a job.': 'JOB',
  'Subscriber said they got an offer.': 'OFFER',
  'Subscriber said they got a promotion.': 'PROMOTION',
  'Subscriber said they passed an exam or test.': 'EXAM_OR_TEST',
  'Subscriber said they finished a course or degree.': 'COURSE_OR_DEGREE',
};
function boundedLimit(value: number | undefined, fallback: number, maximum: number) {
  if (value === undefined) return fallback;
  if (!Number.isInteger(value) || value < 1) throw new RangeError('Attention limits must be positive integers.');
  return Math.min(value, maximum);
}
function memoryEvidence(memory: ContinuityEvidence): AttentionEvidence {
  return { table: 'relationship_continuity_memories', id: memory.id,
    sourceMessageId: memory.sourceMessageId ? known(memory.sourceMessageId) : unknown(),
    sourceType: memory.sourceType ? known(memory.sourceType) : unknown(),
    createdAt: memory.createdAt, updatedAt: known(memory.updatedAt) };
}
function project(snapshot: CreatorRelationshipSnapshotV1): CreatorAttentionItemV1[] {
  const p = snapshot.creatorPrivate;
  const base = { relationship: snapshot.relationship, snapshotCapturedAt: snapshot.capturedAt };
  const items: CreatorAttentionItemV1[] = [];
  for (const decision of p.pendingDecisions.items) {
    items.push({ ...base, id: `${snapshot.relationship.id}:DECISION_REQUIRED:${decision.id}`,
      kind: 'DECISION_REQUIRED', reason: { kind: 'DECISION_REQUIRED', code: 'PENDING_HUMAN_REPLY', status: decision.status },
      summary: decision.question, evidence: { table: 'pending_human_replies', id: decision.id,
        sourceMessageId: decision.sourceMessageId, sourceType: unknown('NOT_REPRESENTED'),
        createdAt: decision.createdAt, updatedAt: decision.draftUpdatedAt ? known(decision.draftUpdatedAt) : unknown('NOT_REPRESENTED') } });
  }
  for (const loop of p.openLoops.items) {
    if (loop.memoryType !== 'OPEN_LOOP' || loop.status !== 'active') continue;
    items.push({ ...base, id: `${snapshot.relationship.id}:OPEN_LOOP:${loop.id}`, kind: 'OPEN_LOOP',
      reason: { kind: 'OPEN_LOOP', code: 'ACTIVE_OPEN_LOOP', dueAt: loop.dueAt ? known(loop.dueAt) : unknown() },
      summary: loop.content, evidence: memoryEvidence(loop) });
  }
  for (const memory of p.subscriberContinuity.items) {
    // Only the existing extractor's explicit milestone vocabulary, with human
    // Subscriber source provenance corroborated in bounded Snapshot history.
    const milestone = Object.prototype.hasOwnProperty.call(milestones, memory.content) ? milestones[memory.content] : undefined;
    const source = p.history.references.find(message => message.id === memory.sourceMessageId);
    if (memory.memoryType !== 'SHARED_MOMENT' || memory.status !== 'active' ||
        memory.sourceType !== 'SUBSCRIBER_MESSAGE' || memory.shareClass !== 'RELATIONSHIP_PRIVATE' ||
        !Number.isFinite(memory.confidence) || memory.confidence < 0.9 || memory.confidence > 1 ||
        !milestone || source?.role !== 'subscriber' || source.source !== 'human') continue;
    items.push({ ...base, id: `${snapshot.relationship.id}:PERSONAL_MOMENT:${memory.id}`, kind: 'PERSONAL_MOMENT',
      reason: { kind: 'PERSONAL_MOMENT', code: 'RECORDED_SUBSCRIBER_MILESTONE', milestone },
      summary: memory.content, evidence: memoryEvidence(memory) });
  }
  return items;
}
function compare(a: string, b: string) { return a < b ? -1 : a > b ? 1 : 0; }

/** Internal Creator-only server read. authenticatedUserId must come from trusted
 * authentication (currentUserId), never request JSON. No HTTP route in V1.
 * Cursor covers examined relationships, including ones with zero attention.
 */
export async function getCreatorAttentionV1ForUser(
  db: SnapshotDatabase, authenticatedUserId: string,
  options: { relationshipLimit?: number; evidenceLimit?: number; afterRelationshipId?: string } = {},
): Promise<CreatorAttentionV1> {
  if (!authenticatedUserId?.trim()) throw new RelationshipSnapshotAccessError();
  const relationshipLimit = boundedLimit(options.relationshipLimit, 5, 10);
  const evidenceLimit = boundedLimit(options.evidenceLimit, 20, 50);
  const cursor = options.afterRelationshipId ?? '';
  if (typeof cursor !== 'string' || cursor.length > 200) throw new RangeError('Invalid relationship cursor.');
  const client = await db.connect();
  let creatorId: string;
  let ids: string[];
  let hasMoreRelationships: boolean;
  try {
    await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const actor = await client.query<{ creator_id: string }>(`/* attention:creator */
      SELECT c.id AS creator_id FROM account_links a JOIN creators c ON c.id = a.creator_id
      WHERE a.auth_user_id = $1 LIMIT 1`, [authenticatedUserId]);
    if (!actor.rows[0]) throw new RelationshipSnapshotAccessError();
    creatorId = actor.rows[0].creator_id;
    const rows = await client.query<{ id: string }>(`/* attention:relationships */
      SELECT id FROM relationships WHERE creator_id = $1 AND id::text COLLATE "C" > $2
      ORDER BY id::text COLLATE "C" ASC LIMIT $3`, [creatorId, cursor, relationshipLimit + 1]);
    ids = rows.rows.slice(0, relationshipLimit).map(row => row.id);
    hasMoreRelationships = rows.rows.length > relationshipLimit;
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK'); throw error;
  } finally { client.release(); }
  const items: CreatorAttentionItemV1[] = [];
  const relationships: CreatorAttentionV1['relationships'] = [];
  for (const relationshipId of ids) {
    const snapshot = await getRelationshipSnapshotV1ForUser(db, authenticatedUserId,
      { audience: 'creator', relationshipId }, { limit: evidenceLimit });
    if (snapshot.audience !== 'creator' || snapshot.relationship.creatorId !== creatorId) throw new RelationshipSnapshotAccessError();
    const projected = project(snapshot);
    items.push(...projected);
    const p = snapshot.creatorPrivate;
    relationships.push({ relationshipId, snapshotCapturedAt: snapshot.capturedAt,
      activity: p.activity, presenceEvidenceIds: p.presence.events.map(event => event.id),
      evidenceTruncated: { decisions: p.pendingDecisions.hasMore, openLoops: p.openLoops.hasMore,
        continuity: p.subscriberContinuity.hasMore, history: p.history.hasMore, presence: p.presence.hasMore },
      personalMomentEvidence: projected.some(item => item.kind === 'PERSONAL_MOMENT') ? known('ELIGIBLE_RECORDS_OBSERVED') : unknown() });
  }
  items.sort((a, b) => compare(a.relationship.id, b.relationship.id) || compare(a.kind, b.kind) || compare(a.evidence.id, b.evidence.id));
  return { version: 'CREATOR_ATTENTION_V1', audience: 'creator', creatorId, items,
    order: 'RELATIONSHIP_ID_ASC_KIND_ASC_EVIDENCE_ID_ASC', relationships,
    page: { relationshipLimit, evidenceLimit, hasMoreRelationships,
      nextRelationshipCursor: hasMoreRelationships ? ids.at(-1) ?? null : null,
      consistency: 'PER_RELATIONSHIP_SNAPSHOT' } };
}
