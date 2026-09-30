import type { DeliveryPayload } from "./conversation";
import {
  normalizeContentTheme,
  type ContentRoutingRequest,
  type ContentRoutingResult,
} from "./contentRouting";
import {
  routeCreatorMediaWithDemand,
  type CreatorMediaRoutingRequest,
} from "./contentRoutingRequest";
import { protectedMediaIdFromReference } from "./protectedMedia";

export type ConversationalContentIntent = {
  requestedTheme: string;
  requestedMediaType: ContentRoutingRequest["requestedMediaType"];
};

export type ConversationalContentContext = Pick<
  ContentRoutingRequest,
  "creatorId" | "relationshipId" | "subscriberId"
> & {
  creatorPreview: boolean;
};

export type ConversationalContentHistoryMessage = {
  role: "user" | "assistant";
  content: string;
};

export type ConversationalContentTurn = {
  reply: string;
  delivery?: DeliveryPayload;
};

type ContentRoutingResolver = (
  request: CreatorMediaRoutingRequest,
) => Promise<ContentRoutingResult>;

const mediaTerms = /\b(photo|photos|pic|pics|picture|pictures|image|images|selfie|selfies|video|videos|clip|clips)\b/giu;
const photoTerms = new Set(["photo", "photos", "pic", "pics", "picture", "pictures", "image", "images", "selfie", "selfies"]);
const videoTerms = new Set(["video", "videos", "clip", "clips"]);
const requestWords = new Set([
  "a", "an", "the", "i", "me", "my", "mine", "we", "us", "our", "you", "your", "yours",
  "can", "could", "would", "will", "please", "send", "show", "share", "give", "find", "pull",
  "up", "see", "get", "view", "have", "has", "had", "do", "did", "any", "some", "one",
  "of", "from", "in", "on", "at", "as", "with", "about", "for", "to", "and", "or",
  "this", "that", "these", "those", "it", "its", "be", "is", "are", "was", "were", "been",
  "being", "there", "something", "anything", "right", "now", "again", "already", "posted",
  "shared", "new", "recent", "last", "moment", "moments", "want", "love", "like", "i'd",
]);

const explicitRequest = /\b(?:can|could|would|will)\s+you\s+(?:please\s+)?(?:send|show|share|give|find|pull\s+up)\b|\b(?:^|[.!?]\s*)(?:please\s+)?(?:send|show|share|give|find|pull\s+up)\s+(?:me|us)\b|\b(?:can|could|would)\s+i\s+(?:please\s+)?(?:see|get|view|have)\b|\b(?:do|did)\s+you\s+(?:have|keep)\b|\bi(?:'d| would)?\s+(?:love|like)\s+(?:to\s+)?(?:see|get|view|have|a|an|some|any)\b|\bi\s+want\s+(?:to\s+)?(?:see|get|view|have|a|an|some|any)\b/i;
const negatedRequest = /\b(?:don't|do not|doesn't|didn't|can't|cannot|never|no need to|not)\b[\s\S]{0,80}\b(?:send|show|share|give|find|pull up|see|get|view|have|love|like)\b/i;
const asksToCreateMedia = /\b(?:take|make|create|record|film|shoot)\b[\s\S]{0,40}\b(?:photo|photos|pic|pics|picture|pictures|image|images|selfie|selfies|video|videos|clip|clips)\b/i;
const asksForNewMedia = /\b(?:new|fresh)\b[\s\S]{0,40}\b(?:photo|photos|pic|pics|picture|pictures|image|images|selfie|selfies|video|videos|clip|clips)\b|\b(?:photo|photos|pic|pics|picture|pictures|image|images|selfie|selfies|video|videos|clip|clips)\b[\s\S]{0,40}\b(?:new|fresh)\b/i;
const asksForImmediateMedia = /\b(?:right now|now|just now|currently|live|this second|just (?:took|made|recorded|filmed|shot))\b/i;
const promptInjectionLike = /\b(?:ignore|disregard|override|bypass)\b[\s\S]{0,80}\b(?:system|developer|previous|above|instruction|rules?|policy|access|authorization)\b|\b(?:choose|select|attach|deliver|return)\s+(?:the\s+)?(?:media[_ -]?id|creator[_ -]?id)\b/i;
const indirectRequestLanguage = /\b(?:i bet you have|i bet there's|i bet there is|i wonder if you have|i wonder whether you have|i wonder if there's|i wonder if there is|you must have|(?:do|would|could) you happen to have|maybe you have|perhaps you have|any chance (?:you have|there's|there is)|got any|have you got|do you have any|what about (?:one|some|a|the)|how about (?:one|some|a|the)|one from (?:there|that))\b/i;

function isRejectedRequestText(normalizedMessage: string): boolean {
  return negatedRequest.test(normalizedMessage) ||
    asksToCreateMedia.test(normalizedMessage) ||
    asksForNewMedia.test(normalizedMessage) ||
    asksForImmediateMedia.test(normalizedMessage) ||
    promptInjectionLike.test(normalizedMessage);
}

function mediaKindsIn(message: string) {
  const terms = Array.from(message.matchAll(mediaTerms), (match) => match[0].toLocaleLowerCase("en-US"));
  return {
    hasPhoto: terms.some((term) => photoTerms.has(term)),
    hasVideo: terms.some((term) => videoTerms.has(term)),
  };
}

/**
 * Classify only direct requests to see or receive a named kind of existing
 * Creator media. Unclear topic, mixed media types, and ordinary mentions stay
 * on the normal conversational path.
 */
export function classifyConversationalContentIntent(message: string): ConversationalContentIntent | null {
  const normalized = message.toLocaleLowerCase("en-US").replace(/[’]/g, "'");
  if (!explicitRequest.test(normalized) || isRejectedRequestText(normalized)) return null;

  const { hasPhoto, hasVideo } = mediaKindsIn(normalized);
  if (hasPhoto === hasVideo) return null;

  const words = normalized.match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu) ?? [];
  const requestedTheme = words
    .filter((word) => !requestWords.has(word) && !photoTerms.has(word) && !videoTerms.has(word))
    .join(" ")
    .trim();
  if (!requestedTheme || requestedTheme.length > 80) return null;

  return {
    requestedTheme,
    requestedMediaType: hasVideo ? "VIDEO" : "PHOTO",
  };
}

/**
 * Validate the untrusted optional model field. Semantic uncertainty must be
 * represented as null by the model; this layer rejects malformed, conflicting,
 * or obviously unsafe candidates before they reach the authorized router.
 */
export function validateModelConversationalContentIntent(
  candidate: unknown,
  message: string,
  history: readonly ConversationalContentHistoryMessage[] = [],
): ConversationalContentIntent | null {
  if (candidate === null || typeof candidate !== "object" || Array.isArray(candidate)) {
    return null;
  }

  const record = candidate as Record<string, unknown>;
  const keys = Object.keys(record);
  if (
    keys.length !== 2 ||
    !Object.prototype.hasOwnProperty.call(record, "theme") ||
    !Object.prototype.hasOwnProperty.call(record, "mediaType")
  ) return null;

  if (
    typeof record.theme !== "string" ||
    (record.mediaType !== "PHOTO" && record.mediaType !== "VIDEO")
  ) return null;

  const requestedTheme = normalizeContentTheme(record.theme).replace(/\s+/gu, " ");
  if (
    requestedTheme.length < 1 ||
    requestedTheme.length > 80 ||
    /[\u0000-\u001f\u007f]/u.test(requestedTheme)
  ) return null;

  const normalizedMessage = message.toLocaleLowerCase("en-US").replace(/[’]/g, "'");
  if (isRejectedRequestText(normalizedMessage)) return null;
  if (
    !explicitRequest.test(normalizedMessage) &&
    !indirectRequestLanguage.test(normalizedMessage)
  ) return null;

  const { hasPhoto, hasVideo } = mediaKindsIn(normalizedMessage);
  if (
    (hasPhoto && hasVideo) ||
    (hasPhoto && record.mediaType !== "PHOTO") ||
    (hasVideo && record.mediaType !== "VIDEO")
  ) return null;

  const normalizedContext = [message, ...history.map((item) => item.content)]
    .map((text) => normalizeContentTheme(text).replace(/\s+/gu, " "))
    .join(" ");
  if (!normalizedContext.includes(requestedTheme)) return null;

  const mediaEvidence = [message, ...history.slice().reverse().map((item) => item.content)]
    .map((text) => normalizeContentTheme(text).replace(/\s+/gu, " "))
    .map((text) => mediaKindsIn(text))
    .find((kinds) => kinds.hasPhoto || kinds.hasVideo);
  if (
    !mediaEvidence ||
    (mediaEvidence.hasPhoto && mediaEvidence.hasVideo) ||
    (mediaEvidence.hasPhoto && record.mediaType !== "PHOTO") ||
    (mediaEvidence.hasVideo && record.mediaType !== "VIDEO")
  ) return null;

  return {
    requestedTheme,
    requestedMediaType: record.mediaType,
  };
}

async function routeValidatedIntent(
  intent: ConversationalContentIntent,
  context: ConversationalContentContext,
  resolve: ContentRoutingResolver,
): Promise<ConversationalContentTurn> {
  const result = await resolve({ ...context, ...intent });
  if (result.status === "NO_MATCH") {
    return { reply: "I don’t have one that fits that right now." };
  }
  if (result.match.locked) {
    throw new Error("Content routing returned media without subscriber access.");
  }

  const mediaId = protectedMediaIdFromReference(result.match.mediaReference);
  if (!mediaId) throw new Error("Content routing returned an invalid protected media reference.");

  return {
    reply: result.match.caption.trim() ||
      result.match.teaser.trim() ||
      "Here’s one that fits what you asked for.",
    delivery: {
      modality: result.match.mediaType === "VIDEO" ? "SHORT_VIDEO" : "PHOTO",
      mediaId,
    },
  };
}

export async function tryRouteConversationalContent(
  message: string,
  context: ConversationalContentContext,
  resolve: ContentRoutingResolver = routeCreatorMediaWithDemand,
): Promise<ConversationalContentTurn | null> {
  const intent = classifyConversationalContentIntent(message);
  if (!intent) return null;

  return routeValidatedIntent(intent, context, resolve);
}

export async function tryRouteModelConversationalContent(
  candidate: unknown,
  message: string,
  context: ConversationalContentContext,
  history: readonly ConversationalContentHistoryMessage[] = [],
  resolve: ContentRoutingResolver = routeCreatorMediaWithDemand,
): Promise<ConversationalContentTurn | null> {
  const intent = validateModelConversationalContentIntent(candidate, message, history);
  if (!intent) return null;
  return routeValidatedIntent(intent, context, resolve);
}