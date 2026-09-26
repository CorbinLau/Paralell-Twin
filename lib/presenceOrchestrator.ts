import type { PresencePulseResult } from "./presencePulse";
import type { SubscriberInteractionFingerprint } from "./subscriberInteractionFingerprint";

export type PresenceModality =
  | "TEXT"
  | "SYNTHETIC_VOICE"
  | "RECORDED_VOICE"
  | "PHOTO"
  | "SHORT_VIDEO"
  | "TEXT_MEDIA"
  | "VOICE_MEDIA"
  | "NO_SEND";

export type MediaScope = "ALL_ELIGIBLE" | "RELATIONSHIP_STAGE" | "SPECIFIC_SUBSCRIBER" | "HUMAN_ONLY";
export type MediaType = "PHOTO" | "SHORT_VIDEO" | "RECORDED_VOICE";
export type AuthorityStatus = "GREEN" | "YELLOW" | "RED";
export type ConversationState = "ACTIVE" | "RECENT" | "IDLE" | "NONE";
export type FlirtationAuthority = "CONFIRMED" | "UNKNOWN" | "RESTRICTED";

export type PresenceMediaAsset = {
  id: string;
  mediaType: MediaType;
  scope: MediaScope;
  subscriberId?: string;
  relationshipStage?: string;
  active: boolean;
  twinDeliveryAllowed: boolean;
  reuseAllowed: boolean;
  intensity?: "CASUAL" | "WARM" | "FLIRTY" | "SUGGESTIVE";
  usedRecently?: boolean;
};

export type PresenceOrchestratorInput = {
  pulse: PresencePulseResult;
  authority?: AuthorityStatus;
  subscriberId?: string;
  relationshipStage?: string;
  currentConversationState?: ConversationState;
  activeBoundary?: boolean;
  pendingHumanReply?: boolean;
  creatorAvailable?: boolean;
  presenceEnabled?: boolean;
  flirtingPermitted?: boolean;
  flirtationAuthority?: FlirtationAuthority;
  suggestiveMediaPermitted?: boolean;
  syntheticVoicePermitted?: boolean;
  subscriberInteractionPrior?: SubscriberInteractionFingerprint;
  recentModalities?: PresenceModality[];
  media?: PresenceMediaAsset[];
};

export type PresenceOrchestratorResult = {
  modality: PresenceModality;
  mediaId?: string;
  voiceProvenance?: "CREATOR_RECORDED" | "SYNTHETIC_TWIN";
  reason: string;
};

export type MediaEligibility = {
  eligible: boolean;
  reason: string;
};

export function inspectMediaEligibility(
  asset: PresenceMediaAsset,
  input: Pick<
    PresenceOrchestratorInput,
    "subscriberId" | "relationshipStage" | "flirtingPermitted" |
    "flirtationAuthority" | "suggestiveMediaPermitted"
  >,
): MediaEligibility {
  if (!asset.active) return { eligible: false, reason: "ASSET_INACTIVE" };
  if (!asset.twinDeliveryAllowed) return { eligible: false, reason: "TWIN_DELIVERY_NOT_AUTHORIZED" };
  if (!asset.reuseAllowed || asset.usedRecently) return { eligible: false, reason: "REUSE_NOT_ALLOWED_OR_RECENT" };
  if (asset.scope === "HUMAN_ONLY") return { eligible: false, reason: "HUMAN_ONLY" };
  if (asset.scope === "SPECIFIC_SUBSCRIBER" &&
      (!input.subscriberId || asset.subscriberId !== input.subscriberId)) {
    return { eligible: false, reason: "SUBSCRIBER_SCOPE_MISMATCH" };
  }
  if (asset.scope === "RELATIONSHIP_STAGE" &&
      (!input.relationshipStage || asset.relationshipStage !== input.relationshipStage)) {
    return { eligible: false, reason: "RELATIONSHIP_STAGE_MISMATCH" };
  }
  if (asset.intensity === "FLIRTY" &&
      (!input.flirtingPermitted || input.flirtationAuthority !== "CONFIRMED")) {
    return { eligible: false, reason: "FLIRTATION_NOT_AUTHORIZED" };
  }
  if (asset.intensity === "SUGGESTIVE" &&
      (!input.suggestiveMediaPermitted || input.flirtationAuthority !== "CONFIRMED")) {
    return { eligible: false, reason: "SUGGESTIVE_MEDIA_NOT_AUTHORIZED" };
  }
  return { eligible: true, reason: "ELIGIBLE" };
}

function eligibleMedia(input: PresenceOrchestratorInput) {
  return (input.media ?? []).filter((asset) =>
    inspectMediaEligibility(asset, input).eligible,
  );
}

function voicePreferenceFromPrior(prior?: SubscriberInteractionFingerprint): boolean {
  const field = prior?.modality;
  if (!field || field.evidenceCount < 3 || field.confidence === "unknown" || field.confidence === "low") {
    return false;
  }
  const voiceCount = field.values.voice ?? 0;
  return voiceCount / field.evidenceCount >= 0.6;
}

export function orchestratePresence(input: PresenceOrchestratorInput): PresenceOrchestratorResult {
  if (input.activeBoundary) {
    return { modality: "NO_SEND", reason: "An active Subscriber boundary blocks proactive presence." };
  }
  if (input.pendingHumanReply) {
    return { modality: "NO_SEND", reason: "A human Creator reply is pending." };
  }
  if (input.creatorAvailable === false || input.presenceEnabled === false) {
    return { modality: "NO_SEND", reason: "Creator presence is unavailable or disabled." };
  }
  if (input.currentConversationState === "ACTIVE" || input.currentConversationState === "RECENT") {
    return { modality: "NO_SEND", reason: "A current or recent conversation should use the normal chat path." };
  }
  if (input.pulse.decision === "NO_SEND") {
    return { modality: "NO_SEND", reason: `Pulse blocked: ${input.pulse.reason}.` };
  }

  const authority = input.authority ?? "YELLOW";
  if (authority === "RED") {
    return { modality: "NO_SEND", reason: "Authority is RED; presence cannot bypass it." };
  }
  if (authority === "YELLOW") {
    return { modality: "TEXT", reason: "YELLOW authority allows only a text surface." };
  }

  const recent = input.recentModalities ?? [];
  const media = eligibleMedia(input);
  const recordedVoice = media.find((asset) => asset.mediaType === "RECORDED_VOICE");
  const photo = media.find((asset) => asset.mediaType === "PHOTO");
  const video = media.find((asset) => asset.mediaType === "SHORT_VIDEO");
  const voicePreferred = voicePreferenceFromPrior(input.subscriberInteractionPrior);
  const syntheticVoiceBlocked = recent.includes("SYNTHETIC_VOICE") || recent.includes("VOICE_MEDIA");

  if (voicePreferred && input.syntheticVoicePermitted && !syntheticVoiceBlocked) {
    return {
      modality: "SYNTHETIC_VOICE",
      voiceProvenance: "SYNTHETIC_TWIN",
      reason: "An aggregate voice preference and explicit synthetic-voice permission are active.",
    };
  }
  if (recordedVoice && !recent.includes("RECORDED_VOICE") && !recent.includes("VOICE_MEDIA")) {
    return {
      modality: "RECORDED_VOICE",
      mediaId: recordedVoice.id,
      voiceProvenance: "CREATOR_RECORDED",
      reason: "Authorized Creator-recorded voice is eligible.",
    };
  }
  if (photo && !recent.includes("PHOTO") && !recent.includes("TEXT_MEDIA")) {
    return {
      modality: photo.intensity === "FLIRTY" ? "TEXT_MEDIA" : "PHOTO",
      mediaId: photo.id,
      reason: "Authorized photo is eligible without repetition.",
    };
  }
  if (video && !recent.includes("SHORT_VIDEO")) {
    return { modality: "SHORT_VIDEO", mediaId: video.id, reason: "Authorized short video is eligible without repetition." };
  }
  return { modality: "TEXT", reason: "Text is the safe default when media is unavailable or saturated." };
}

export const presenceOrchestrator = orchestratePresence;