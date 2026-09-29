import type { DeliveryPayload } from "./conversation";
import {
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
const asksForImmediateMedia = /\b(?:right now|just now|currently|live|this second|just (?:took|made|recorded|filmed|shot))\b/i;

/**
 * Classify only direct requests to see or receive a named kind of existing
 * Creator media. Unclear topic, mixed media types, and ordinary mentions stay
 * on the normal conversational path.
 */
export function classifyConversationalContentIntent(message: string): ConversationalContentIntent | null {
  const normalized = message.toLocaleLowerCase("en-US").replace(/[’]/g, "'");
  if (!explicitRequest.test(normalized) ||
      negatedRequest.test(normalized) ||
      asksToCreateMedia.test(normalized) ||
      asksForImmediateMedia.test(normalized)) return null;

  const terms = Array.from(normalized.matchAll(mediaTerms), (match) => match[0]);
  const hasPhoto = terms.some((term) => photoTerms.has(term));
  const hasVideo = terms.some((term) => videoTerms.has(term));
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

export async function tryRouteConversationalContent(
  message: string,
  context: ConversationalContentContext,
  resolve: ContentRoutingResolver = routeCreatorMediaWithDemand,
): Promise<ConversationalContentTurn | null> {
  const intent = classifyConversationalContentIntent(message);
  if (!intent) return null;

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