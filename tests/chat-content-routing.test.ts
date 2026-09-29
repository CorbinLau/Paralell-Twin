import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  classifyConversationalContentIntent,
  tryRouteConversationalContent,
} from "../lib/conversationalContentRouting";
import {
  routeCreatorMediaWithDemand,
  type CreatorMediaRoutingRequest,
} from "../lib/contentRoutingRequest";
import type { ContentRoutingResult } from "../lib/contentRouting";

const mediaId = "11111111-1111-4111-8111-111111111111";

const context = {
  creatorId: "creator-mia",
  relationshipId: "relationship-mia-alex",
  subscriberId: "subscriber-alex",
  creatorPreview: false,
};

const noMatch: ContentRoutingResult = {
  status: "NO_MATCH",
  requestedTheme: "nurse",
  requestedMediaType: "PHOTO",
  reason: "NO_ELIGIBLE_MEDIA",
};

test("ordinary chat stays on the ordinary path without routing or demand", async () => {
  let routeCalls = 0;
  let demandCalls = 0;
  const resolve = (request: CreatorMediaRoutingRequest) =>
    routeCreatorMediaWithDemand(request, {
      routeCreatorMedia: async () => {
        routeCalls += 1;
        return noMatch;
      },
      recordCreatorContentDemand: async () => {
        demandCalls += 1;
      },
    });

  const turn = await tryRouteConversationalContent("How was your morning?", context, resolve);

  assert.equal(turn, null);
  assert.equal(routeCalls, 0);
  assert.equal(demandCalls, 0);
});

test("a clear conversational media request reaches the existing router", async () => {
  const received: CreatorMediaRoutingRequest[] = [];

  const turn = await tryRouteConversationalContent(
    "Could you send me a photo of you as a nurse?",
    context,
    async (request) => {
      received.push(request);
      return noMatch;
    },
  );

  assert.deepEqual(classifyConversationalContentIntent("Could you send me a photo of you as a nurse?"), {
    requestedTheme: "nurse",
    requestedMediaType: "PHOTO",
  });
  assert.equal(received[0]?.creatorId, context.creatorId);
  assert.equal(received[0]?.relationshipId, context.relationshipId);
  assert.equal(received[0]?.subscriberId, context.subscriberId);
  assert.equal(received[0]?.requestedTheme, "nurse");
  assert.equal(received[0]?.requestedMediaType, "PHOTO");
  assert.ok(turn);
  assert.equal(turn.delivery, undefined);
});

test("natural preference phrasing keeps only the requested theme", () => {
  assert.deepEqual(classifyConversationalContentIntent("I’d love to see a photo of you as a nurse."), {
    requestedTheme: "nurse",
    requestedMediaType: "PHOTO",
  });
  assert.deepEqual(classifyConversationalContentIntent("I want a video of your cooking class."), {
    requestedTheme: "cooking class",
    requestedMediaType: "VIDEO",
  });
});

test("a routing MATCH becomes one protected media attachment", async () => {
  const turn = await tryRouteConversationalContent(
    "Could you share a clip from your cooking class?",
    context,
    async () => ({
      status: "MATCH",
      requestedTheme: "cooking class",
      requestedMediaType: "VIDEO",
      match: {
        mediaType: "VIDEO",
        theme: "cooking class",
        caption: "A cooking class moment",
        teaser: "",
        accessMode: "SUBSCRIBER",
        ppvPriceCents: null,
        locked: false,
        mediaReference: `/api/media/${mediaId}`,
      },
    }),
  );

  assert.ok(turn);
  assert.equal(turn.reply, "A cooking class moment");
  assert.deepEqual(turn.delivery, { modality: "SHORT_VIDEO", mediaId });
  assert.deepEqual(Object.keys(turn).sort(), ["delivery", "reply"]);
});

test("NO_MATCH for a real subscriber records demand through the shared routing path", async () => {
  const recorded: Array<Record<string, unknown>> = [];
  const routeCalls: CreatorMediaRoutingRequest[] = [];
  const result = await routeCreatorMediaWithDemand({
    ...context,
    requestedTheme: "nurse",
    requestedMediaType: "PHOTO",
  }, {
    routeCreatorMedia: async (request) => {
      routeCalls.push({ ...request, creatorPreview: false });
      return noMatch;
    },
    recordCreatorContentDemand: async (demand) => {
      recorded.push(demand);
    },
  });

  assert.equal(result.status, "NO_MATCH");
  assert.equal(routeCalls.length, 1);
  assert.deepEqual(recorded, [{
    creatorId: context.creatorId,
    relationshipId: context.relationshipId,
    theme: "nurse",
    mediaType: "PHOTO",
  }]);
  assert.equal("subscriberId" in recorded[0], false);
});

test("Creator preview NO_MATCH does not record Audience Demand", async () => {
  let demandCalls = 0;
  const result = await routeCreatorMediaWithDemand({
    ...context,
    creatorPreview: true,
    requestedTheme: "nurse",
    requestedMediaType: "PHOTO",
  }, {
    routeCreatorMedia: async () => noMatch,
    recordCreatorContentDemand: async () => {
      demandCalls += 1;
    },
  });

  assert.equal(result.status, "NO_MATCH");
  assert.equal(demandCalls, 0);
});

test("ambiguous, negated, and media-mention-only messages do not route", () => {
  for (const message of [
    "I saw a photo of a nurse today.",
    "Don't send me a photo of a nurse.",
    "Could you send me a photo or a video of a nurse?",
    "Could you send me a photo?",
    "Can you send me a photo you just took of a nurse?",
    "Could you take a new photo of you as a nurse?",
    "I asked someone to send me a photo of a nurse.",
  ]) {
    assert.equal(classifyConversationalContentIntent(message), null, message);
  }
});

test("ordinary chat invokes conversational routing only after existing safety and budget gates", () => {
  const route = readFileSync(resolve(process.cwd(), "app/api/chat/route.ts"), "utf8");

  const redGate = route.indexOf('if (evaluation.status === "RED")');
  const boundedGate = route.indexOf("if (boundedReply !== null)");
  const budgetGate = route.indexOf("if (!await consumeChatBudget");
  const contentRoute = route.indexOf("const contentTurn = await tryRouteConversationalContent");
  const normalHistory = route.indexOf("getRecentHistory(relationship.id");

  assert.ok(redGate >= 0 && redGate < contentRoute);
  assert.ok(boundedGate >= 0 && boundedGate < contentRoute);
  assert.ok(budgetGate >= 0 && budgetGate < contentRoute);
  assert.ok(contentRoute < normalHistory);
  assert.match(route, /creatorPreview:\s*body\.creatorPreview === true/);
});

test("routed media is persisted and restored with its chat exchange", () => {
  const conversation = readFileSync(resolve(process.cwd(), "lib/conversation.ts"), "utf8");

  assert.match(conversation, /delivery_payload\s+AS reply_delivery_payload/);
  assert.match(conversation, /reply_to_message_id,\s*delivery_payload/);
  assert.match(conversation, /delivery \? JSON\.stringify\(delivery\) : null/);
  assert.match(conversation, /delivery_payload:\s*row\.reply_delivery_payload/);
});