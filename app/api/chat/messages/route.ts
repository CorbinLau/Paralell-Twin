import { NextResponse } from "next/server";
import { getLiveMessages } from "@/lib/conversation";
import { getActiveCreatorCanon } from "@/lib/creatorCanon";
import { getCreatorPersonas } from "@/lib/creatorPersonas";
import { accessErrorResponse, requireCreatorPreviewRelationship, requireSubscriberRelationship } from "@/lib/actor";
import { reauthorizeHistoricalMediaMessages } from "@/lib/conversationMediaAuthorization";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const slug = url.searchParams.get("relationship") ?? "";
    const creatorPreview = url.searchParams.get("creatorPreview") === "1";
    const relationship = creatorPreview
      ? await requireCreatorPreviewRelationship(slug)
      : await requireSubscriberRelationship(slug);
    const [persistedMessages, canon, personas] = await Promise.all([
      getLiveMessages(relationship.id), getActiveCreatorCanon(relationship.creatorId),
      getCreatorPersonas(relationship.creatorId),
    ]);
    const messages = creatorPreview
      ? persistedMessages
      : await reauthorizeHistoricalMediaMessages(persistedMessages, {
        creatorId: relationship.creatorId,
        subscriberId: relationship.subscriberId,
        relationshipId: relationship.id,
      });
    return NextResponse.json({
      messages, creatorDisplayName: canon.name,
      personas: personas.filter((persona) => persona.active)
        .map(({ key, name, tagline }) => ({ key, name, tagline })),
    }, { headers: {
      "Cache-Control": "no-store",
      ...(url.searchParams.get("creatorPreview") === "1" ? { "X-Development-Preview": "creator-b" } : {}),
    } });
  } catch (error) {
    const accessError = accessErrorResponse(error);
    if (accessError) return accessError;
    console.error("Could not load persistent conversation messages.");
    return NextResponse.json({ error: "Conversation unavailable." }, { status: 503 });
  }
}