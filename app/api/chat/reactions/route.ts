import { NextResponse } from "next/server";
import {
  accessErrorResponse,
  currentUserId,
  requireSubscriberRelationshipForUser,
  type AuthorizedRelationship,
} from "@/lib/actor";
import {
  listSubscriberMediaLikes,
  removeSubscriberMediaLike,
  setSubscriberMediaLike,
  type SubscriberMediaReactionRemoveResult,
  type SubscriberMediaReactionWrite,
  type SubscriberMediaReactionWriteResult,
} from "@/lib/subscriberMediaReactions";

export const dynamic = "force-dynamic";

const slugPattern = /^[a-z0-9][a-z0-9-]{0,79}$/;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type MutationBody = {
  relationship: string;
  messageId: string;
};

export type SubscriberMediaReactionRouteDependencies = {
  currentUserId: () => Promise<string>;
  authorizeRelationship: (userId: string, slug: string) => Promise<AuthorizedRelationship>;
  listLikes: (relationshipId: string) => Promise<string[]>;
  setLike: (
    input: SubscriberMediaReactionWrite,
  ) => Promise<SubscriberMediaReactionWriteResult | null>;
  removeLike: (
    input: SubscriberMediaReactionWrite,
  ) => Promise<SubscriberMediaReactionRemoveResult | null>;
};

const defaultDependencies: SubscriberMediaReactionRouteDependencies = {
  currentUserId,
  authorizeRelationship: requireSubscriberRelationshipForUser,
  listLikes: listSubscriberMediaLikes,
  setLike: setSubscriberMediaLike,
  removeLike: removeSubscriberMediaLike,
};

function noStore(response: NextResponse): NextResponse {
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

function json(body: unknown, status = 200): NextResponse {
  return noStore(NextResponse.json(body, { status }));
}

function parseMutationBody(value: unknown): MutationBody | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  if (keys.length !== 2 || keys[0] !== "messageId" || keys[1] !== "relationship") {
    return null;
  }
  if (
    typeof record.relationship !== "string" ||
    !slugPattern.test(record.relationship) ||
    typeof record.messageId !== "string" ||
    !uuidPattern.test(record.messageId)
  ) return null;
  return { relationship: record.relationship, messageId: record.messageId };
}

function parseRelationshipSlug(request: Request): string | null {
  const url = new URL(request.url);
  if (url.searchParams.has("creatorPreview")) return null;
  const slug = url.searchParams.get("relationship");
  return typeof slug === "string" && slugPattern.test(slug) ? slug : null;
}

export function createSubscriberMediaReactionHandlers(
  dependencies: SubscriberMediaReactionRouteDependencies = defaultDependencies,
) {
  async function authorize(slug: string): Promise<AuthorizedRelationship> {
    const userId = await dependencies.currentUserId();
    return dependencies.authorizeRelationship(userId, slug);
  }

  async function handleFailure(error: unknown): Promise<NextResponse> {
    const accessResponse = accessErrorResponse(error);
    if (accessResponse) return noStore(accessResponse);
    console.error("Could not process Subscriber media reaction.");
    return json({ error: "Media reaction unavailable." }, 503);
  }

  async function GET(request: Request): Promise<NextResponse> {
    const slug = parseRelationshipSlug(request);
    if (!slug) return json({ error: "Conversation not found." }, 404);
    try {
      const relationship = await authorize(slug);
      const mediaIds = await dependencies.listLikes(relationship.id);
      return json({ mediaIds });
    } catch (error) {
      return handleFailure(error);
    }
  }

  async function mutate(
    request: Request,
    operation: "set" | "remove",
  ): Promise<NextResponse> {
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return json({ error: "Invalid request body." }, 400);
    }
    const parsed = parseMutationBody(body);
    if (!parsed) return json({ error: "Invalid request body." }, 400);

    try {
      const relationship = await authorize(parsed.relationship);
      const input: SubscriberMediaReactionWrite = {
        relationshipId: relationship.id,
        creatorId: relationship.creatorId,
        deliveryMessageId: parsed.messageId,
      };
      const result = operation === "set"
        ? await dependencies.setLike(input)
        : await dependencies.removeLike(input);
      if (!result) return json({ error: "Delivered media not found." }, 404);
      return json({
        mediaId: result.mediaId,
        liked: operation === "set",
      });
    } catch (error) {
      return handleFailure(error);
    }
  }

  return {
    GET,
    PUT: (request: Request) => mutate(request, "set"),
    DELETE: (request: Request) => mutate(request, "remove"),
  };
}

const handlers = createSubscriberMediaReactionHandlers();

export const GET = handlers.GET;
export const PUT = handlers.PUT;
export const DELETE = handlers.DELETE;