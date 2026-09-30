import { NextResponse } from "next/server";
import {
  evaluateMessage,
  type PersonaName,
} from "@/lib/relationshipBrain";
import {
  getChatExchangeByRequestId,
  getRecentHistory,
  getRelevantHumanMemories,
  getRelationshipCreatorSentiment,
  persistChatExchange,
  withCreatorPreviewProvenance,
  type ChatExchange,
} from "@/lib/conversation";
import { getActiveCreatorCanon } from "@/lib/creatorCanon";
import { classifierPersonaNames, getActivePersona, personaKeys, type PersonaKey } from "@/lib/creatorPersonas";
import {
  requireSubscriberRelationship,
  requireCreatorPreviewRelationship,
  currentUserId,
  accessErrorResponse,
  type AuthorizedRelationship,
} from "@/lib/actor";
import { reauthorizeHistoricalMediaExchange } from "@/lib/conversationMediaAuthorization";
import { acquireChatTurn, consumeChatBudget, releaseChatTurn } from "@/lib/chatBudget";
import { randomUUID } from "node:crypto";
import {
  getBoundedYellowReply,
} from "@/lib/relationshipPipeline";
import { runConversationTurn } from "@/lib/conversationTurn";
import { getCreatorLinguisticProfile } from "@/lib/creatorFingerprintStore";
import { getDb } from "@/lib/db";
import { getActiveRelationshipContinuity, getPermittedSubscriberInteractionPrior } from "@/lib/relationshipContinuityStore";
import { persistChatExchangeWithRecovery } from "@/lib/chatDurability";
import {
  tryRouteConversationalContent,
  tryRouteModelConversationalContent,
} from "@/lib/conversationalContentRouting";

async function respondWithPersistedExchange(
  exchange: ChatExchange,
  relationship: AuthorizedRelationship,
  creatorPreview: boolean,
) {
  if (creatorPreview) return NextResponse.json(exchange);
  const subscriberExchange = await reauthorizeHistoricalMediaExchange(exchange, {
    creatorId: relationship.creatorId,
    subscriberId: relationship.subscriberId,
    relationshipId: relationship.id,
  });
  return NextResponse.json(subscriberExchange);
}

export async function POST(request: Request) {
  let body: {
    message?: unknown; relationship?: unknown; personaKey?: unknown; persona?: unknown;
    requestId?: unknown; creatorPreview?: unknown;
  };
  // Authenticate and resolve tenant before parsing content or touching chat storage.
  let relationship: Awaited<ReturnType<typeof requireSubscriberRelationship>>;

  try {
    await currentUserId();
  } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json({ error: "Authentication unavailable." }, { status: 503 });
  }
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (body.creatorPreview !== undefined && typeof body.creatorPreview !== "boolean") {
    return NextResponse.json({ error: "Invalid preview mode." }, { status: 400 });
  }
  try {
    relationship = body.creatorPreview === true
      ? await requireCreatorPreviewRelationship(typeof body.relationship === "string" ? body.relationship : "")
      : await requireSubscriberRelationship(typeof body.relationship === "string" ? body.relationship : "");
  } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json({ error: "Conversation unavailable." }, { status: 503 });
  }

  const message = typeof body.message === "string" ? body.message.trim().slice(0, 2000) : "";
  if (!message) {
    return NextResponse.json({ error: "Message is required." }, { status: 400 });
  }
  if (body.requestId !== undefined && (typeof body.requestId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.requestId))) {
    return NextResponse.json({ error: "Invalid request ID." }, { status: 400 });
  }
  const requestId = typeof body.requestId === "string" ? body.requestId : randomUUID();
  let lock: Awaited<ReturnType<typeof acquireChatTurn>>;
  try {
    lock = await acquireChatTurn(relationship.id);
  } catch {
    return NextResponse.json({ error: "Conversation unavailable." }, { status: 503 });
  }
  if (!lock) return NextResponse.json({ error: "A reply is still processing. Please retry." }, {
    status: 409, headers: { "Retry-After": "2" },
  });
  try {
    const existing = await getChatExchangeByRequestId(relationship.id, requestId, message);
    if (existing) {
      return respondWithPersistedExchange(existing, relationship, body.creatorPreview === true);
    }

    const legacyKey = Object.entries(classifierPersonaNames)
      .find(([, name]) => name === body.persona)?.[0] as PersonaKey | undefined;
    if (body.persona !== undefined && !legacyKey) {
      return NextResponse.json({ error: "This side of the creator is unavailable." }, { status: 400 });
    }
    const requestedKey = body.personaKey ?? legacyKey;
    if (requestedKey !== undefined && (typeof requestedKey !== "string" ||
        !personaKeys.includes(requestedKey as PersonaKey))) {
      return NextResponse.json({ error: "This side of the creator is unavailable." }, { status: 400 });
    }
    const selectedPersona = await getActivePersona(relationship.creatorId, requestedKey as PersonaKey | undefined);
    if (!selectedPersona) return NextResponse.json({ error: "This side of the creator is not available." }, { status: 409 });
    const persona: PersonaName = classifierPersonaNames[selectedPersona.key];
    const stage = relationship.stage;
    const creatorCanon = await getActiveCreatorCanon(relationship.creatorId);
    const creatorSentiment = await getRelationshipCreatorSentiment(relationship.id, creatorCanon);
    const [subscriberContinuity, subscriberInteractionPrior] = await Promise.all([
      getActiveRelationshipContinuity(getDb(), relationship.id),
      getPermittedSubscriberInteractionPrior(getDb(), relationship.subscriberId),
    ]);
    const evaluation = evaluateMessage(message, stage, persona, creatorSentiment);
    const immediateTurnInput = {
      message,
      evaluation,
      stage,
      persona: selectedPersona,
      creatorCanon,
      creatorSentiment,
      subscriberName: relationship.subscriberName,
      relationshipId: relationship.id,
      history: [],
      subscriberContinuity,
      subscriberInteractionPrior,
    };

    if (evaluation.status === "RED") {
      const turn = await runConversationTurn(immediateTurnInput);
      const persistence = await persistChatExchangeWithRecovery(
        requestId,
        (retryRequestId) => persistChatExchange(
          relationship.id, message, turn.response.text, true, retryRequestId,
        ),
      );
      if (!persistence.ok) {
        console.error("Could not persist the deferred question for the creator.");
        return NextResponse.json(persistence.body, {
          status: persistence.status,
          headers: { "Cache-Control": "no-store" },
        });
      }
      return respondWithPersistedExchange(
        persistence.exchange, relationship, body.creatorPreview === true,
      );
    }
    const boundedReply = getBoundedYellowReply(message, evaluation, persona);
    if (boundedReply !== null) {
      const turn = await runConversationTurn(immediateTurnInput);
      return respondWithPersistedExchange(await persistChatExchange(
        relationship.id, message, turn.response.text, false, requestId,
      ), relationship, body.creatorPreview === true);
    }

    if (!await consumeChatBudget(lock, relationship.id)) {
      return NextResponse.json({ error: "Conversation limit reached. Please try later." }, {
        status: 429, headers: { "Retry-After": "60" },
      });
    }
    const contentTurn = await tryRouteConversationalContent(message, {
      creatorId: relationship.creatorId,
      relationshipId: relationship.id,
      subscriberId: relationship.subscriberId,
      creatorPreview: body.creatorPreview === true,
    });
    if (contentTurn) {
      const persistence = await persistChatExchangeWithRecovery(
        requestId,
        (retryRequestId) => persistChatExchange(
          relationship.id,
          message,
          contentTurn.reply,
          false,
          retryRequestId,
          withCreatorPreviewProvenance(contentTurn.delivery, body.creatorPreview === true),
        ),
      );
      if (!persistence.ok) {
        return NextResponse.json(persistence.body, {
          status: persistence.status,
          headers: { "Cache-Control": "no-store" },
        });
      }
      return respondWithPersistedExchange(
        persistence.exchange, relationship, body.creatorPreview === true,
      );
    }
    const [history, humanConfirmedMemories, linguisticProfile] = await Promise.all([
      getRecentHistory(relationship.id, creatorCanon),
      getRelevantHumanMemories(relationship.id, relationship.subscriberName, message, creatorCanon),
      getCreatorLinguisticProfile(relationship.creatorId),
    ]);
    const turn = await runConversationTurn({
      message,
      evaluation,
      stage,
      persona: selectedPersona,
      creatorCanon,
      creatorSentiment,
      creatorLinguisticFingerprint: linguisticProfile.fingerprint,
      creatorStylePreferences: linguisticProfile.preferences,
      subscriberName: relationship.subscriberName,
      relationshipId: relationship.id,
      history,
      humanConfirmedMemories,
      subscriberContinuity,
      subscriberInteractionPrior,
      mode: "Mystery", // Browser-selected mode never asserts human authorship.
    });
    const modelContentTurn = turn.usedLiveLlm &&
      !turn.response.wasRewritten &&
      !turn.response.createsPendingReply
      ? await tryRouteModelConversationalContent(
          turn.mediaIntent,
          message,
          {
            creatorId: relationship.creatorId,
            relationshipId: relationship.id,
            subscriberId: relationship.subscriberId,
            creatorPreview: body.creatorPreview === true,
          },
          history,
        )
      : null;
    if (modelContentTurn) {
      const persistence = await persistChatExchangeWithRecovery(
        requestId,
        (retryRequestId) => persistChatExchange(
          relationship.id,
          message,
          modelContentTurn.reply,
          false,
          retryRequestId,
          withCreatorPreviewProvenance(modelContentTurn.delivery, body.creatorPreview === true),
        ),
      );
      if (!persistence.ok) {
        return NextResponse.json(persistence.body, {
          status: persistence.status,
          headers: { "Cache-Control": "no-store" },
        });
      }
      return respondWithPersistedExchange(
        persistence.exchange, relationship, body.creatorPreview === true,
      );
    }
    return respondWithPersistedExchange(await persistChatExchange(
      relationship.id, message, turn.response.text, turn.response.createsPendingReply, requestId,
    ), relationship, body.creatorPreview === true);
  } catch (error) {
    console.error("Could not complete the conversation exchange.", error);
    return NextResponse.json({ error: "Conversation unavailable. Please try again." }, { status: 503 });
  } finally {
    await releaseChatTurn(lock, relationship.id);
  }
}
