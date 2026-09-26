import { acquireChatTurn, releaseChatTurn } from "./chatBudget";
import { getActiveCreatorCanon } from "./creatorCanon";
import { getCreatorLinguisticProfile } from "./creatorFingerprintStore";
import { getActivePersona, classifierPersonaNames } from "./creatorPersonas";
import {
  getRecentHistory,
  getRelevantHumanMemories,
  getRelationshipCreatorSentiment,
  type DeliveryPayload,
} from "./conversation";
import { getDb } from "./db";
import { evaluateMessage } from "./relationshipBrain";
import { evaluatePresencePulse, type QuietWindow } from "./presencePulse";
import { orchestratePresence, type PresenceMediaAsset, type PresenceModality } from "./presenceOrchestrator";
import { getActiveRelationshipContinuity, getPermittedSubscriberInteractionPrior } from "./relationshipContinuityStore";
import { getRecurringContextTriggers, selectDueOpenLoop, fallbackPresenceText } from "./presenceEvaluation";
import { generatePresenceMessage } from "./presenceMessage";
import {
  getDeliveredPresenceOpportunityIds,
  hasDeliveredPresenceOpportunity,
  getPresenceSimulationState,
  getRecentPresenceEvents,
  persistPresenceEvaluation,
  savePresenceSimulationState,
  type PresenceEvaluationEvent,
  type PresenceSimulationState,
} from "./presenceHistory";
import type { AuthorizedRelationship } from "./actor";

type SettingsRow = {
  proactive_presence_enabled: boolean;
  presence_intensity: string;
  quiet_windows: unknown;
  timezone_name: string;
  flirting_permitted: boolean;
  suggestive_media_permitted: boolean;
  synthetic_voice_permitted: boolean;
};
type ActivityRow = {
  id: string;
  role: "subscriber" | "creator";
  source: "human" | "twin";
  content: string;
  created_at: Date;
  message_order: string;
};
type AssetRow = {
  id: string;
  media_type: string;
  subscriber_scope: string;
  subscriber_id: string | null;
  relationship_stage: string | null;
  active: boolean;
  twin_delivery_allowed: boolean;
  reuse_allowed: boolean;
  intensity: string | null;
};
type PresenceMessageGenerator = (
  input: Parameters<typeof generatePresenceMessage>[0],
) => Promise<Pick<Awaited<ReturnType<typeof generatePresenceMessage>>, "text" | "createsPendingReply">>;

const QUIET_MINUTES = 30;
const ADVANCE_HOURS = 25;

export function advanceSimulationTime(
  state: PresenceSimulationState | null,
  hours = ADVANCE_HOURS,
  now = new Date(),
): Omit<PresenceSimulationState, "updatedAt"> {
  const current = Math.max(now.getTime(), state ? new Date(state.simulatedNow).getTime() : 0);
  return {
    creatorAway: state?.creatorAway ?? false,
    simulatedNow: new Date(current + hours * 60 * 60 * 1000).toISOString(),
  };
}

function safeQuietWindows(value: unknown): QuietWindow[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is QuietWindow => {
    if (typeof item !== "object" || item === null) return false;
    const row = item as Record<string, unknown>;
    return typeof row.start === "string" && /^\d{2}:\d{2}$/.test(row.start) &&
      typeof row.end === "string" && /^\d{2}:\d{2}$/.test(row.end);
  });
}

function mapMediaAssets(rows: AssetRow[]): PresenceMediaAsset[] {
  const scopes = ["ALL_ELIGIBLE", "RELATIONSHIP_STAGE", "SPECIFIC_SUBSCRIBER", "HUMAN_ONLY"] as const;
  const mediaTypes = ["PHOTO", "SHORT_VIDEO", "RECORDED_VOICE"] as const;
  return rows
    .filter((row) => scopes.includes(row.subscriber_scope as typeof scopes[number]) &&
      mediaTypes.includes(row.media_type as typeof mediaTypes[number]))
    .map((row) => ({
      id: row.id,
      mediaType: row.media_type as PresenceMediaAsset["mediaType"],
      scope: row.subscriber_scope as PresenceMediaAsset["scope"],
      ...(row.subscriber_id ? { subscriberId: row.subscriber_id } : {}),
      ...(row.relationship_stage ? { relationshipStage: row.relationship_stage } : {}),
      active: row.active === true,
      twinDeliveryAllowed: row.twin_delivery_allowed === true,
      reuseAllowed: row.reuse_allowed === true,
      ...(row.intensity && ["CASUAL", "WARM", "FLIRTY", "SUGGESTIVE"].includes(row.intensity)
        ? { intensity: row.intensity as PresenceMediaAsset["intensity"] }
        : {}),
    }));
}

function eventFromDecision(
  relationshipId: string,
  evaluatedAt: string,
  decision: PresenceEvaluationEvent["decision"],
  reason: string,
  modality: PresenceModality,
  extra: Partial<PresenceEvaluationEvent> = {},
): PresenceEvaluationEvent {
  return { relationshipId, evaluatedAt, decision, reason, modality, delivered: false, ...extra };
}

function modalityDelivery(result: ReturnType<typeof orchestratePresence>): DeliveryPayload | undefined {
  if (result.modality === "NO_SEND") return undefined;
  return {
    modality: result.modality,
    ...(result.mediaId ? { mediaId: result.mediaId } : {}),
    ...(result.voiceProvenance ? { voiceProvenance: result.voiceProvenance } : {}),
    fixture: true,
  } as const;
}

export async function evaluateCreatorBPresence(
  relationship: AuthorizedRelationship,
  options: { generateMessage?: PresenceMessageGenerator } = {},
) {
  const db = getDb();
  const lock = await acquireChatTurn(relationship.id);
  if (!lock) {
    return { busy: true as const };
  }
  try {
    const [savedState, settingsResult, memories, events, activityResult] = await Promise.all([
      getPresenceSimulationState(relationship.id),
      db.query<SettingsRow>(
        `SELECT proactive_presence_enabled, presence_intensity, quiet_windows, timezone_name,
                flirting_permitted, suggestive_media_permitted, synthetic_voice_permitted
         FROM creator_presence_settings WHERE creator_id = $1`,
        [relationship.creatorId],
      ),
      getActiveRelationshipContinuity(db, relationship.id, 100),
      getRecentPresenceEvents(relationship.id, 50),
      db.query<ActivityRow>(
        `SELECT id, role, source, content, created_at, message_order
         FROM conversation_messages WHERE relationship_id = $1
         ORDER BY message_order DESC LIMIT 100`,
        [relationship.id],
      ),
    ]);
    const actualNow = new Date();
    const state = savedState ?? {
      creatorAway: false,
      simulatedNow: actualNow.toISOString(),
      updatedAt: actualNow.toISOString(),
    };
    const latestActivity = activityResult.rows[0];
    const simulatedTime = Math.max(
      new Date(state.simulatedNow).getTime(),
      latestActivity?.created_at.getTime() ?? 0,
      actualNow.getTime() < new Date(state.simulatedNow).getTime() ? 0 : actualNow.getTime(),
    );
    const evaluatedAt = new Date(simulatedTime).toISOString();
    const persistedState = await savePresenceSimulationState(relationship.id, {
      creatorAway: state.creatorAway,
      simulatedNow: evaluatedAt,
    });

    if (!state.creatorAway) {
      const event = eventFromDecision(
        relationship.id, evaluatedAt, "NO_SEND", "CREATOR_AVAILABLE", "NO_SEND",
      );
      const persisted = await persistPresenceEvaluation({ event });
      return { busy: false as const, event: { ...event, delivered: persisted.delivered }, state: persistedState };
    }

    const settings = settingsResult.rows[0];
    const presenceEnabled = settings?.proactive_presence_enabled === true;
    const intensity = ["QUIET", "NORMAL", "CLOSE"].includes(settings?.presence_intensity)
      ? settings!.presence_intensity as "QUIET" | "NORMAL" | "CLOSE"
      : "NORMAL";
    const timezoneName = settings?.timezone_name || "UTC";
    const now = new Date(evaluatedAt);
    const deliveredOpportunityIds = await getDeliveredPresenceOpportunityIds(
      relationship.id,
      memories
        .filter((memory) => memory.memory_type === "OPEN_LOOP")
        .map((memory) => memory.id),
      db,
    );
    const selectedLoop = selectDueOpenLoop(memories, now, deliveredOpportunityIds);
    const recurringContexts = getRecurringContextTriggers(memories, timezoneName);
    const loopTriggers = selectedLoop ? [{
      dueAt: selectedLoop.due_at!,
      confidence: selectedLoop.confidence,
    }] : [];
    const lastPresenceResult = await db.query<{
      message_order: string;
      message_created_at: Date;
      related_memory_id: string | null;
    }>(
      `SELECT p.message_order, p.created_at AS message_created_at,
              h.metadata->>'relatedMemoryId' AS related_memory_id
       FROM relationship_continuity_memories h
       JOIN conversation_messages p ON p.id = h.source_message_id
       WHERE h.relationship_id = $1 AND h.memory_type = 'PRESENCE_HISTORY'
         AND h.metadata->>'kind' = 'EVALUATION'
         AND h.metadata->>'decision' = 'SEND'
         AND h.metadata->>'delivered' = 'true'
       ORDER BY p.message_order DESC LIMIT 1`,
      [relationship.id],
    );
    const latestPresence = lastPresenceResult.rows[0];
    const presenceOrder = Number(latestPresence?.message_order ?? -1);
    const postPresenceActivity = latestPresence
      ? activityResult.rows.find((item) => Number(item.message_order) > presenceOrder)
      : undefined;
    const postPresenceIsRecent = !!postPresenceActivity &&
      actualNow.getTime() - postPresenceActivity.created_at.getTime() <= QUIET_MINUTES * 60_000 &&
      actualNow.getTime() >= postPresenceActivity.created_at.getTime();
    const simulatedQuiet = latestActivity
      ? now.getTime() - latestActivity.created_at.getTime() <= QUIET_MINUTES * 60_000
      : false;
    const currentConversationState = postPresenceIsRecent || simulatedQuiet ? "RECENT" as const : "IDLE" as const;
    const recentSubscriber = activityResult.rows.find((item) => item.role === "subscriber");
    const recentCreator = activityResult.rows.find((item) => item.role === "creator");
    const boundaryResult = await db.query<{ active: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM relationship_continuity_memories
         WHERE relationship_id = $1 AND memory_type = 'BOUNDARY' AND status = 'active'
           AND share_class = 'RELATIONSHIP_PRIVATE'
           AND (expires_at IS NULL OR expires_at > $2::timestamptz)
       ) AS active`,
      [relationship.id, evaluatedAt],
    );
    const pendingResult = await db.query<{ pending: boolean }>(
      `SELECT EXISTS (
         SELECT 1 FROM pending_human_replies
         WHERE relationship_id = $1 AND status IN ('pending', 'drafted')
       ) AS pending`,
      [relationship.id],
    );
    const evaluationWindow = now.getTime() - 24 * 60 * 60 * 1000;
    const recentEvents = events.filter((event) => {
      const time = new Date(event.evaluatedAt).getTime();
      return Number.isFinite(time) && time <= now.getTime() && time >= evaluationWindow;
    });
    const recentDelivered = recentEvents.filter((event) => event.delivered);
    const recentReplies = latestPresence
      ? activityResult.rows.filter((item) =>
          item.role === "subscriber" && Number(item.message_order) > presenceOrder,
        ).length
      : 0;
    const pulse = evaluatePresencePulse({
      now: evaluatedAt,
      subscriberBoundaryActive: boundaryResult.rows[0]?.active === true,
      pendingHumanReply: pendingResult.rows[0]?.pending === true,
      // Here this is delivery-channel availability, not the simulated online status.
      creatorAvailable: true,
      presenceEnabled,
      intensity,
      timezoneName,
      quietWindows: safeQuietWindows(settings?.quiet_windows),
      currentConversationState,
      recentSubscriberActivityAt: recentSubscriber?.created_at,
      recentCreatorActivityAt: recentCreator?.created_at,
      activityQuietPeriodMinutes: QUIET_MINUTES,
      openLoops: loopTriggers,
      recurringContexts,
      recentPushes: recentDelivered.length,
      recentReplies,
      recentMediaCount: recentDelivered.filter((event) =>
        event.modality !== "TEXT" && event.modality !== "NO_SEND",
      ).length,
    });

    const creatorCanon = await getActiveCreatorCanon(relationship.creatorId);
    const creatorSentiment = await getRelationshipCreatorSentiment(relationship.id, creatorCanon);
    const persona = await getActivePersona(relationship.creatorId);
    const relatedMemoryId = pulse.trigger === "OPEN_LOOP"
      ? selectedLoop?.id
      : pulse.trigger === "RECURRING_CONTEXT"
        ? recurringContexts[0]?.memoryId
        : undefined;
    let sourceText = "";
    if (relatedMemoryId) {
      const sourceResult = await db.query<{ content: string }>(
        `SELECT cm.content FROM relationship_continuity_memories m
         JOIN conversation_messages cm ON cm.id = m.source_message_id
         WHERE m.id = $1::uuid AND m.relationship_id = $2`,
        [relatedMemoryId, relationship.id],
      );
      sourceText = sourceResult.rows[0]?.content ?? "";
    }
    const evaluation = sourceText && persona
      ? evaluateMessage(sourceText, relationship.stage, classifierPersonaNames[persona.key], creatorSentiment)
      : null;
    const orchestrator = orchestratePresence({
      pulse,
      authority: evaluation?.status ?? "RED",
      subscriberId: relationship.subscriberId,
      relationshipStage: relationship.stage,
      currentConversationState,
      activeBoundary: boundaryResult.rows[0]?.active === true,
      pendingHumanReply: pendingResult.rows[0]?.pending === true,
      // Keep the accepted unavailable/disabled gates intact; only the dev panel
      // can advance the separate simulated offline state.
      creatorAvailable: true,
      presenceEnabled,
      flirtingPermitted: settings?.flirting_permitted === true,
      flirtationAuthority: creatorSentiment.flirtation === "restricted" ? "RESTRICTED" : "CONFIRMED",
      suggestiveMediaPermitted: settings?.suggestive_media_permitted === true,
      syntheticVoicePermitted: settings?.synthetic_voice_permitted === true,
      subscriberInteractionPrior: await getPermittedSubscriberInteractionPrior(db, relationship.subscriberId) ?? undefined,
      recentModalities: recentDelivered.map((event) => event.modality),
      media: mapMediaAssets((await db.query<AssetRow>(
        `SELECT id, media_type, subscriber_scope, subscriber_id, relationship_stage, active,
                twin_delivery_allowed, reuse_allowed, intensity
         FROM creator_media_assets WHERE creator_id = $1 ORDER BY created_at DESC LIMIT 100`,
        [relationship.creatorId],
      )).rows).map((asset) => ({
        ...asset,
        usedRecently: recentDelivered.some((event) => event.mediaId === asset.id),
      })),
    });

    let event = eventFromDecision(
      relationship.id,
      evaluatedAt,
      pulse.decision === "SEND" && orchestrator.modality !== "NO_SEND" ? "SEND" : "NO_SEND",
      pulse.reason,
      orchestrator.modality,
      {
        ...(relatedMemoryId ? { relatedMemoryId } : {}),
        ...(orchestrator.mediaId ? { mediaId: orchestrator.mediaId } : {}),
        orchestratorReason: orchestrator.reason,
      },
    );
    const alreadyDelivered = event.decision === "SEND" && relatedMemoryId
      ? await hasDeliveredPresenceOpportunity(relationship.id, relatedMemoryId, db)
      : false;
    if (alreadyDelivered) {
      event = {
        ...event,
        decision: "NO_SEND",
        reason: "ALREADY_DELIVERED",
        modality: "NO_SEND",
        delivered: false,
        orchestratorReason: "This relationship-scoped opportunity was already delivered.",
      };
    }
    let message: string | undefined;
    if (event.decision === "SEND") {
      if (!relatedMemoryId || !persona || !sourceText || !evaluation) {
        event = { ...event, decision: "NO_SEND", reason: "PRESENCE_CONTEXT_UNAVAILABLE", modality: "NO_SEND" };
      } else {
        const [history, humanConfirmedMemories, subscriberInteractionPrior, profile] = await Promise.all([
          getRecentHistory(relationship.id, creatorCanon),
          getRelevantHumanMemories(relationship.id, relationship.subscriberName, sourceText, creatorCanon),
          getPermittedSubscriberInteractionPrior(db, relationship.subscriberId),
          getCreatorLinguisticProfile(relationship.creatorId),
        ]);
        const result = await (options.generateMessage ?? generatePresenceMessage)({
          message: sourceText,
          evaluation,
          stage: relationship.stage,
          persona,
          creatorCanon,
          creatorSentiment,
          subscriberName: relationship.subscriberName,
          relationshipId: relationship.id,
          history,
          humanConfirmedMemories,
          subscriberContinuity: memories,
          subscriberInteractionPrior,
          creatorLinguisticFingerprint: profile.fingerprint,
          creatorStylePreferences: profile.preferences,
          mode: "Mystery",
          instruction: pulse.trigger === "OPEN_LOOP"
            ? "Ask a brief, natural follow-up about the outcome of the event. The outcome is unknown; do not assume it went well or badly."
            : "Write a brief, natural message that fits a recurring time context. Do not claim that the Subscriber is currently commuting or doing anything in particular.",
          fallbackText: fallbackPresenceText(
            selectedLoop?.normalized_key ?? String(recurringContexts[0]?.kind ?? ""),
            sourceText,
          ),
        });
        if (result.createsPendingReply || !result.text.trim()) {
          event = { ...event, decision: "NO_SEND", reason: "POST_GENERATION_AUTHORITY_REVIEW", modality: "NO_SEND" };
        } else {
          message = result.text;
        }
      }
    }

    const delivery = event.decision === "SEND" ? modalityDelivery(orchestrator) : undefined;
    const persisted = await persistPresenceEvaluation({
      event,
      message,
      delivery,
      opportunityId: relatedMemoryId,
    });
    event = { ...event, delivered: persisted.delivered };
    return {
      busy: false as const,
      event,
      pulse,
      orchestrator,
      deduplicated: alreadyDelivered || persisted.deduplicated,
      state: persistedState,
    };
  } finally {
    await releaseChatTurn(lock, relationship.id);
  }
}

export async function setCreatorBPresenceState(
  relationship: AuthorizedRelationship,
  action: "away" | "return" | "advance",
) {
  const current = await getPresenceSimulationState(relationship.id);
  const actualNow = new Date();
  const baseTime = Math.max(
    actualNow.getTime(),
    current ? new Date(current.simulatedNow).getTime() : 0,
  );
  const next = action === "advance"
    ? advanceSimulationTime(current, ADVANCE_HOURS, actualNow)
    : {
        creatorAway: action === "away",
        simulatedNow: new Date(baseTime).toISOString(),
      };
  return savePresenceSimulationState(relationship.id, next);
}