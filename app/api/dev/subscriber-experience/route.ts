import { NextResponse } from "next/server";
import { accessErrorResponse, requireCreatorPreviewRelationship } from "@/lib/actor";
import { getDb } from "@/lib/db";
import {
  evaluateCreatorBPresence,
  setCreatorBPresenceState,
} from "@/lib/devPresenceSimulation";
import { getPresenceSimulationState, getRecentPresenceEvents } from "@/lib/presenceHistory";

export const dynamic = "force-dynamic";

function unavailable() {
  return NextResponse.json({ error: "Development preview unavailable." }, { status: 404 });
}

async function resolvePreview() {
  if (process.env.NODE_ENV !== "development") return null;
  return requireCreatorPreviewRelationship("beta-b");
}

export async function GET() {
  let relationship;
  try {
    relationship = await resolvePreview();
  } catch (error) {
    return accessErrorResponse(error) ?? unavailable();
  }
  if (!relationship) return unavailable();
  try {
    const db = getDb();
    const [state, memories, events, settings] = await Promise.all([
      getPresenceSimulationState(relationship.id),
      db.query<{
        id: string; memory_type: string; content: string; evidence_count: number;
        due_at: Date | null; status: "active" | "resolved"; resolution: string | null;
      }>(
        `SELECT id, memory_type, content, evidence_count, due_at, status,
                metadata->'resolution'->>'summary' AS resolution
         FROM relationship_continuity_memories
         WHERE relationship_id = $1 AND share_class = 'RELATIONSHIP_PRIVATE'
           AND memory_type IN ('FACT', 'OPEN_LOOP', 'SHARED_MOMENT', 'INSIDE_JOKE', 'RECURRING_CONTEXT')
           AND status IN ('active', 'resolved')
         ORDER BY updated_at DESC LIMIT 50`,
        [relationship.id],
      ),
      getRecentPresenceEvents(relationship.id, 12),
      db.query<{ proactive_presence_enabled: boolean; synthetic_voice_permitted: boolean }>(
        `SELECT proactive_presence_enabled, synthetic_voice_permitted
         FROM creator_presence_settings WHERE creator_id = $1`,
        [relationship.creatorId],
      ),
    ]);
    const now = new Date().toISOString();
    return NextResponse.json({
      relationship: {
        slug: relationship.slug,
        subscriberName: relationship.subscriberName,
      },
      state: state ?? { creatorAway: false, simulatedNow: now, updatedAt: now },
      settings: {
        proactivePresenceEnabled: settings.rows[0]?.proactive_presence_enabled === true,
        syntheticVoicePermitted: settings.rows[0]?.synthetic_voice_permitted === true,
      },
      memories: memories.rows.map((memory) => ({
        id: memory.id,
        type: memory.memory_type,
        content: memory.content,
        evidenceCount: memory.evidence_count,
        dueAt: memory.due_at?.toISOString() ?? null,
        status: memory.status,
        resolution: memory.resolution,
      })),
      history: events,
    }, { headers: { "Cache-Control": "no-store", "X-Development-Preview": "creator-b" } });
  } catch {
    return NextResponse.json({ error: "Development scenario could not be loaded." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  let relationship;
  try {
    relationship = await resolvePreview();
  } catch (error) {
    return accessErrorResponse(error) ?? unavailable();
  }
  if (!relationship) return unavailable();
  let body: { action?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (body.action !== "away" && body.action !== "return" &&
      body.action !== "advance" && body.action !== "evaluate") {
    return NextResponse.json({ error: "Unsupported development action." }, { status: 400 });
  }
  try {
    if (body.action === "evaluate") {
      const result = await evaluateCreatorBPresence(relationship);
      if (result.busy) return NextResponse.json({ error: "Conversation is active; evaluate again after it settles." }, { status: 409 });
      return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
    }
    const state = await setCreatorBPresenceState(relationship, body.action);
    return NextResponse.json({ state }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Development action could not be completed." }, { status: 503 });
  }
}