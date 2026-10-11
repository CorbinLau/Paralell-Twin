import type { RelationshipStage } from './relationshipBrain';

/** Internal only. userId MUST come from currentUserId(), never request JSON.
 * No routes import this module in V1. All reads use one read-only transaction.
 */
export interface SnapshotClient {
  query<T = Record<string, unknown>>(sql: string, values?: unknown[]): Promise<{ rows: T[] }>;
  release(): void;
}
export interface SnapshotDatabase { connect(): Promise<SnapshotClient> }
export type SnapshotRequest =
  | { audience: 'creator'; relationshipId: string }
  | { audience: 'subscriber'; creatorSlug: string };
export class RelationshipSnapshotAccessError extends Error {
  readonly status = 404;
  constructor() { super('Relationship not found.'); }
}
export type EvidenceState<T> =
  | { status: 'known'; value: T }
  | { status: 'unknown'; reason: 'NO_EVIDENCE' | 'NOT_REPRESENTED' };
type Timestamp = string;
type RelationshipRow = {
  id: string; creator_id: string; subscriber_id: string; slug: string;
  creator_name: string; subscriber_name: string; stage: RelationshipStage;
  created_at: Timestamp; updated_at: Timestamp;
};
export type HistoryReference = {
  id: string; sequence: string; role: 'creator' | 'subscriber'; source: 'human' | 'twin';
  createdAt: Timestamp;
};
export type AuthorityEvidence = {
  id: string; sourceMessageId: string; content: string; authority: 'human_confirmed';
  reviewStatus: 'clear' | 'canon_conflict'; createdAt: Timestamp; sourceCreatedAt: Timestamp;
};
export type ContinuityEvidence = {
  id: string; sourceMessageId: string | null; sourceType: string; memoryType: string;
  content: string; confidence: number; shareClass: string;
  status: 'active'; dueAt: Timestamp | null; expiresAt: Timestamp | null;
  createdAt: Timestamp; updatedAt: Timestamp; lastReferencedAt: Timestamp;
};
export type PendingDecision = {
  id: string; question: string; status: 'pending' | 'drafted';
  draft: string | null; createdAt: Timestamp; draftUpdatedAt: Timestamp | null;
  sourceMessageId: EvidenceState<string>;
};
export type MembershipProjection = {
  status: 'ACTIVE' | 'ENDED' | 'NONE'; entitled: boolean;
  subscriptionId: string | null; startedAt: Timestamp | null;
  endedAt: Timestamp | null; updatedAt: Timestamp | null;
  communicationAccess: EvidenceState<never>;
};
export type SubscriberRelationshipSnapshotV1 = {
  version: 'RELATIONSHIP_SNAPSHOT_V1'; audience: 'subscriber'; capturedAt: Timestamp;
  relationship: { id: string; creatorId: string; creatorSlug: string; creatorName: string };
  membership: MembershipProjection;
};
export type CreatorRelationshipSnapshotV1 = {
  version: 'RELATIONSHIP_SNAPSHOT_V1'; audience: 'creator'; capturedAt: Timestamp;
  relationship: {
    id: string; creatorId: string; subscriberId: string; creatorSlug: string;
    creatorName: string; subscriberName: string; stage: RelationshipStage;
    createdAt: Timestamp; updatedAt: Timestamp; operationalLifecycle: EvidenceState<never>;
  };
  membership: MembershipProjection;
  creatorPrivate: {
    history: { references: HistoryReference[]; latestSequence: EvidenceState<string>; limit: number; hasMore: boolean };
    authorityMemory: { items: AuthorityEvidence[]; hasMore: boolean };
    subscriberContinuity: { items: ContinuityEvidence[]; hasMore: boolean };
    currentContext: { status: 'evidence_only'; authorityMemoryIds: string[]; memoryIds: string[]; historyMessageIds: string[]; relevance: 'ACTIVE_RECENT_NOT_SEMANTICALLY_RANKED' };
    openLoops: { items: ContinuityEvidence[]; hasMore: boolean };
    subscriberBoundaries: { items: ContinuityEvidence[]; hasMore: boolean };
    creatorBoundaries: { items: Array<{ id: string; content: string; createdAt: Timestamp; updatedAt: Timestamp }>; hasMore: boolean };
    authorityConstraints: {
      creatorClaimsRequireHumanEvidence: true; subscriberContinuityIsNotCreatorAuthority: true;
      canonConflictMemoryIsNotUsableAuthority: true;
      trust: EvidenceState<never>; warmth: EvidenceState<never>; flirtation: EvidenceState<never>;
    };
    communication: {
      scope: 'THIS_RELATIONSHIP'; basis: 'BOUNDED_RECENT_HISTORY';
      subscriberMessageCount: number; averageTextCharacters: EvidenceState<number>;
      preference: EvidenceState<never>; modalityPreference: EvidenceState<never>;
    };
    pendingDecisions: { items: PendingDecision[]; hasMore: boolean };
    presence: { events: ContinuityEvidence[]; hasMore: boolean; settings: EvidenceState<{
      proactiveEnabled: boolean; intensity: string; timezone: string; quietWindows: unknown; updatedAt: Timestamp;
    }> };
    activity: { basis: 'BOUNDED_RECENT_HISTORY'; lastSubscriberAt: EvidenceState<Timestamp>;
      lastTwinAt: EvidenceState<Timestamp>; lastHumanCreatorAt: EvidenceState<Timestamp> };
    limitPerEvidenceCollection: number;
  };
};

type MessageRow = { id: string; sequence: string; role: HistoryReference['role']; source: HistoryReference['source']; created_at: string; characters: number };
type AuthorityRow = { id: string; source_message_id: string; content: string; authority: 'human_confirmed'; review_status: AuthorityEvidence['reviewStatus']; created_at: string; source_created_at: string };
type ContinuityRow = { id: string; source_message_id: string | null; source_type: string; memory_type: string; content: string; confidence: string | number; share_class: string; status: 'active'; due_at: string | null; expires_at: string | null; created_at: string; updated_at: string; last_referenced_at: string };
type SubscriptionRow = { id: string; status: 'ACTIVE' | 'ENDED'; started_at: string; ended_at: string | null; updated_at: string };
type PendingRow = { id: string; original_question: string; status: PendingDecision['status']; draft_reply: string | null; created_at: string; draft_updated_at: string | null };
type BoundaryRow = { id: string; content: string; created_at: string; updated_at: string };
type PresenceRow = { proactive_presence_enabled: boolean; presence_intensity: string; timezone_name: string; quiet_windows: unknown; updated_at: string };
const unknown = <T>(reason: 'NO_EVIDENCE' | 'NOT_REPRESENTED' = 'NO_EVIDENCE'): EvidenceState<T> => ({ status: 'unknown', reason });
const known = <T>(value: T): EvidenceState<T> => ({ status: 'known', value });
function limit(value: number | undefined): number {
  if (value === undefined) return 20;
  if (!Number.isFinite(value) || value < 1) throw new RangeError('Snapshot limit must be a positive finite number.');
  return Math.min(50, Math.floor(value));
}
function bounded<T>(rows: T[], maximum: number) { return { items: rows.slice(0, maximum), hasMore: rows.length > maximum }; }
function continuity(row: ContinuityRow): ContinuityEvidence {
  return { id: row.id, sourceMessageId: row.source_message_id, sourceType: row.source_type,
    memoryType: row.memory_type, content: row.content, confidence: Number(row.confidence),
    shareClass: row.share_class, status: row.status, dueAt: row.due_at, expiresAt: row.expires_at,
    createdAt: row.created_at, updatedAt: row.updated_at, lastReferencedAt: row.last_referenced_at };
}

/** Exact allowlist projection: no spread of the private snapshot or nested metadata. */
export function projectSubscriberRelationshipSnapshot(snapshot: CreatorRelationshipSnapshotV1): SubscriberRelationshipSnapshotV1 {
  return { version: snapshot.version, audience: 'subscriber', capturedAt: snapshot.capturedAt,
    relationship: { id: snapshot.relationship.id, creatorId: snapshot.relationship.creatorId,
      creatorSlug: snapshot.relationship.creatorSlug, creatorName: snapshot.relationship.creatorName },
    membership: safeMembership(snapshot.membership) };
}
function safeMembership(m: MembershipProjection): MembershipProjection {
  return { status: m.status, entitled: m.entitled, subscriptionId: m.subscriptionId,
    startedAt: m.startedAt, endedAt: m.endedAt, updatedAt: m.updatedAt,
    communicationAccess: unknown('NOT_REPRESENTED') };
}

export async function getRelationshipSnapshotV1ForUser(
  db: SnapshotDatabase, authenticatedUserId: string, request: SnapshotRequest,
  options: { limit?: number } = {},
): Promise<CreatorRelationshipSnapshotV1 | SubscriberRelationshipSnapshotV1> {
  if (!authenticatedUserId.trim()) throw new RelationshipSnapshotAccessError();
  if (request.audience !== 'creator' && request.audience !== 'subscriber') throw new RelationshipSnapshotAccessError();
  if ((request.audience === 'subscriber' && !/^[a-z0-9][a-z0-9-]{0,79}$/.test(request.creatorSlug)) ||
      (request.audience === 'creator' && (!request.relationshipId || request.relationshipId.length > 200))) {
    throw new RelationshipSnapshotAccessError();
  }
  const maximum = limit(options.limit);
  const client = await db.connect();
  try {
    await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
    // Same account_links authority as actor.ts; no development fallback or preview bypass.
    const resolved = await client.query<RelationshipRow>(`/* snapshot:relationship */
      SELECT r.id, r.creator_id, r.subscriber_id, r.stage, c.slug,
        c.display_name AS creator_name, s.display_name AS subscriber_name,
        r.created_at::text, r.updated_at::text
      FROM account_links a JOIN relationships r ON ${request.audience === 'creator' ? 'r.creator_id = a.creator_id' : 'r.subscriber_id = a.subscriber_id'}
      JOIN creators c ON c.id = r.creator_id JOIN subscribers s ON s.id = r.subscriber_id
      WHERE a.auth_user_id = $1 AND ${request.audience === 'creator' ? 'r.id = $2' : 'c.slug = $2'} LIMIT 1`,
    [authenticatedUserId, request.audience === 'creator' ? request.relationshipId : request.creatorSlug]);
    const r = resolved.rows[0];
    if (!r) throw new RelationshipSnapshotAccessError();
    const captured = await client.query<{ at: string }>('/* snapshot:clock */ SELECT transaction_timestamp()::text AS at');
    const capturedAt = captured.rows[0]?.at;
    if (!capturedAt) throw new Error('Snapshot clock unavailable.');
    const subscription = await client.query<SubscriptionRow>(`/* snapshot:membership */
      SELECT id, status, started_at::text, ended_at::text, updated_at::text
      FROM relationship_subscriptions WHERE creator_id = $1 AND subscriber_id = $2 LIMIT 1`, [r.creator_id, r.subscriber_id]);
    const m = subscription.rows[0];
    const membership: MembershipProjection = { status: m?.status ?? 'NONE', entitled: m?.status === 'ACTIVE',
      subscriptionId: m?.id ?? null, startedAt: m?.started_at ?? null, endedAt: m?.ended_at ?? null,
      updatedAt: m?.updated_at ?? null, communicationAccess: unknown('NOT_REPRESENTED') };
    // Subscriber authorization never loads Creator-private evidence at all.
    if (request.audience === 'subscriber') {
      await client.query('COMMIT');
      return { version: 'RELATIONSHIP_SNAPSHOT_V1', audience: 'subscriber', capturedAt,
        relationship: { id: r.id, creatorId: r.creator_id, creatorSlug: r.slug, creatorName: r.creator_name }, membership };
    }
    const history = await client.query<MessageRow>(`/* snapshot:history */
      SELECT id, message_order::text AS sequence, role, source, created_at::text, length(content) AS characters
      FROM conversation_messages WHERE relationship_id = $1 ORDER BY message_order DESC LIMIT $2`, [r.id, maximum + 1]);
    const authority = await client.query<AuthorityRow>(`/* snapshot:authority */
      SELECT rm.id, rm.source_message_id, rm.content, rm.authority, rm.review_status,
        rm.created_at::text, cm.created_at::text AS source_created_at
      FROM relationship_memories rm JOIN conversation_messages cm ON cm.id = rm.source_message_id
      WHERE rm.relationship_id = $1 AND cm.relationship_id = $1
        AND rm.authority = 'human_confirmed' AND cm.role = 'creator' AND cm.source = 'human'
      ORDER BY cm.message_order DESC LIMIT $2`, [r.id, maximum + 1]);
    async function memories(kind: string, types: string[]) {
      const result = await client.query<ContinuityRow>(`/* snapshot:${kind} */
        SELECT id, source_message_id, source_type, memory_type, content, confidence, share_class, status,
          due_at::text, expires_at::text, created_at::text, updated_at::text, last_referenced_at::text
        FROM relationship_continuity_memories WHERE relationship_id = $1
          AND status = 'active' AND (expires_at IS NULL OR expires_at > transaction_timestamp())
          AND memory_type = ANY($2::text[])
        ORDER BY last_referenced_at DESC, id LIMIT $3`, [r.id, types, maximum + 1]);
      return bounded(result.rows.map(continuity), maximum);
    }
    const subscriberContinuity = await memories('continuity', ['FACT', 'SHARED_MOMENT', 'INSIDE_JOKE', 'RECURRING_CONTEXT']);
    const openLoops = await memories('loops', ['OPEN_LOOP']);
    const subscriberBoundaries = await memories('subscriber-boundaries', ['BOUNDARY']);
    const presenceEvents = await memories('presence-events', ['PRESENCE_HISTORY']);
    const boundaries = await client.query<BoundaryRow>(`/* snapshot:creator-boundaries */
      SELECT id, content, created_at::text, updated_at::text FROM creator_canon_items
      WHERE creator_id = $1 AND category = 'boundary' AND active = true
      ORDER BY updated_at DESC, id LIMIT $2`, [r.creator_id, maximum + 1]);
    const pending = await client.query<PendingRow>(`/* snapshot:pending */
      SELECT id, original_question, status, draft_reply, created_at::text, draft_updated_at::text
      FROM pending_human_replies WHERE relationship_id = $1 AND status IN ('pending', 'drafted')
      ORDER BY created_at DESC, id LIMIT $2`, [r.id, maximum + 1]);
    const presence = await client.query<PresenceRow>(`/* snapshot:presence-settings */
      SELECT proactive_presence_enabled, presence_intensity, timezone_name, quiet_windows, updated_at::text
      FROM creator_presence_settings WHERE creator_id = $1 LIMIT 1`, [r.creator_id]);
    const recent = history.rows.slice(0, maximum);
    const subscriberMessages = recent.filter(item => item.role === 'subscriber');
    const last = (role: MessageRow['role'], source?: MessageRow['source']): EvidenceState<string> => {
      const row = recent.find(item => item.role === role && (!source || item.source === source));
      return row ? known(row.created_at) : unknown();
    };
    const settings = presence.rows[0];
    const snapshot: CreatorRelationshipSnapshotV1 = {
      version: 'RELATIONSHIP_SNAPSHOT_V1', audience: 'creator', capturedAt,
      relationship: { id: r.id, creatorId: r.creator_id, subscriberId: r.subscriber_id,
        creatorSlug: r.slug, creatorName: r.creator_name, subscriberName: r.subscriber_name, stage: r.stage,
        createdAt: r.created_at, updatedAt: r.updated_at, operationalLifecycle: unknown('NOT_REPRESENTED') }, membership,
      creatorPrivate: {
        history: { references: [...recent].reverse().map(item => ({ id: item.id, sequence: item.sequence,
          role: item.role, source: item.source, createdAt: item.created_at })),
          latestSequence: recent[0] ? known(recent[0].sequence) : unknown(), limit: maximum, hasMore: history.rows.length > maximum },
        authorityMemory: bounded(authority.rows.map(item => ({ id: item.id, sourceMessageId: item.source_message_id,
          content: item.content, authority: item.authority, reviewStatus: item.review_status,
          createdAt: item.created_at, sourceCreatedAt: item.source_created_at })), maximum),
        subscriberContinuity, openLoops, subscriberBoundaries,
        currentContext: { status: 'evidence_only', authorityMemoryIds: authority.rows.slice(0, maximum).filter(item => item.review_status === 'clear').map(item => item.id),
          memoryIds: [...subscriberContinuity.items, ...openLoops.items].map(item => item.id),
          historyMessageIds: recent.map(item => item.id), relevance: 'ACTIVE_RECENT_NOT_SEMANTICALLY_RANKED' },
        creatorBoundaries: bounded(boundaries.rows.map(item => ({ id: item.id, content: item.content,
          createdAt: item.created_at, updatedAt: item.updated_at })), maximum),
        authorityConstraints: { creatorClaimsRequireHumanEvidence: true, subscriberContinuityIsNotCreatorAuthority: true,
          canonConflictMemoryIsNotUsableAuthority: true, trust: unknown('NOT_REPRESENTED'),
          warmth: unknown('NOT_REPRESENTED'), flirtation: unknown('NOT_REPRESENTED') },
        communication: { scope: 'THIS_RELATIONSHIP', basis: 'BOUNDED_RECENT_HISTORY', subscriberMessageCount: subscriberMessages.length,
          averageTextCharacters: subscriberMessages.length ? known(subscriberMessages.reduce((sum, item) => sum + item.characters, 0) / subscriberMessages.length) : unknown(),
          preference: unknown('NOT_REPRESENTED'), modalityPreference: unknown('NOT_REPRESENTED') },
        pendingDecisions: bounded(pending.rows.map(item => ({ id: item.id, question: item.original_question,
          status: item.status, draft: item.draft_reply, createdAt: item.created_at,
          draftUpdatedAt: item.draft_updated_at, sourceMessageId: unknown<string>('NOT_REPRESENTED') })), maximum),
        presence: { events: presenceEvents.items, hasMore: presenceEvents.hasMore, settings: settings ? known({
          proactiveEnabled: settings.proactive_presence_enabled, intensity: settings.presence_intensity,
          timezone: settings.timezone_name, quietWindows: settings.quiet_windows, updatedAt: settings.updated_at }) : unknown() },
        activity: { basis: 'BOUNDED_RECENT_HISTORY', lastSubscriberAt: last('subscriber'),
          lastTwinAt: last('creator', 'twin'), lastHumanCreatorAt: last('creator', 'human') },
        limitPerEvidenceCollection: maximum,
      },
    };
    await client.query('COMMIT');
    return snapshot;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* Preserve the original failure. */ }
    throw error;
  } finally { client.release(); }
}
