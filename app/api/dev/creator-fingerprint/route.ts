import { NextResponse } from "next/server";
import { accessErrorResponse, requireCreator } from "@/lib/actor";
import {
  creatorStylePreferenceKeys,
  isValidCreatorStylePreference,
  linguisticContexts,
} from "@/lib/creatorFingerprint";
import {
  addCreatorProvidedSample,
  getCreatorLinguisticProfile,
  removeCreatorStylePreference,
  saveCreatorStylePreference,
} from "@/lib/creatorFingerprintStore";
import type { RelationshipStage } from "@/lib/relationshipBrain";

export const dynamic = "force-dynamic";

const relationshipStages: RelationshipStage[] = ["New", "Familiar", "Close", "Intimate"];
const emotionalContexts = ["positive", "neutral", "negative", "unspecified"] as const;

type DevelopmentCreatorAccess =
  | { creatorId: string; response: null }
  | { creatorId: null; response: NextResponse };

async function getDevelopmentCreatorId(): Promise<DevelopmentCreatorAccess> {
  if (process.env.NODE_ENV !== "development") {
    return {
      creatorId: null,
      response: NextResponse.json({ error: "Not found." }, { status: 404 }),
    };
  }
  try {
    const { creatorId } = await requireCreator();
    return { creatorId, response: null };
  } catch (error) {
    const response = accessErrorResponse(error);
    return {
      creatorId: null,
      response: response ?? NextResponse.json({ error: "Creator access required." }, { status: 403 }),
    };
  }
}

export async function GET() {
  const access = await getDevelopmentCreatorId();
  if (access.creatorId === null) return access.response;
  try {
    const profile = await getCreatorLinguisticProfile(access.creatorId);
    return NextResponse.json(profile, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("Could not inspect the Creator linguistic fingerprint.");
    return NextResponse.json({ error: "Creator fingerprint unavailable." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  const access = await getDevelopmentCreatorId();
  if (access.creatorId === null) return access.response;
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (body.kind === "sample") {
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (!text || text.length > 2000) {
      return NextResponse.json({ error: "Sample text must be between 1 and 2000 characters." }, { status: 400 });
    }
    if (body.contextCategory !== undefined &&
        !linguisticContexts.includes(body.contextCategory as typeof linguisticContexts[number])) {
      return NextResponse.json({ error: "Unknown expression context." }, { status: 400 });
    }
    if (body.emotionalContext !== undefined &&
        !emotionalContexts.includes(body.emotionalContext as typeof emotionalContexts[number])) {
      return NextResponse.json({ error: "Unknown emotional context." }, { status: 400 });
    }
    if (body.relationshipStage !== undefined &&
        !relationshipStages.includes(body.relationshipStage as RelationshipStage)) {
      return NextResponse.json({ error: "Unknown relationship stage." }, { status: 400 });
    }
    try {
      const id = await addCreatorProvidedSample(access.creatorId, {
        text,
        context: body.contextCategory as typeof linguisticContexts[number] | undefined,
        emotionalContext: body.emotionalContext as typeof emotionalContexts[number] | undefined,
        relationshipStage: body.relationshipStage as RelationshipStage | undefined,
      });
      const profile = await getCreatorLinguisticProfile(access.creatorId);
      return NextResponse.json({ id, fingerprint: profile.fingerprint }, { status: 201 });
    } catch {
      console.error("Could not save a Creator-provided style sample.");
      return NextResponse.json({ error: "Creator sample could not be saved." }, { status: 503 });
    }
  }

  if (body.kind === "preference") {
    if (!isValidCreatorStylePreference(body.key, body.value)) {
      return NextResponse.json({
        error: `Preference must use one of these keys: ${creatorStylePreferenceKeys.join(", ")} and a valid value.`,
      }, { status: 400 });
    }
    try {
      const id = await saveCreatorStylePreference(access.creatorId, body.key, body.value);
      const profile = await getCreatorLinguisticProfile(access.creatorId);
      return NextResponse.json({ id, preferences: profile.preferences }, { status: 201 });
    } catch {
      console.error("Could not save an explicit Creator style preference.");
      return NextResponse.json({ error: "Creator preference could not be saved." }, { status: 503 });
    }
  }

  return NextResponse.json({ error: "Use kind 'sample' or 'preference'." }, { status: 400 });
}

export async function DELETE(request: Request) {
  const access = await getDevelopmentCreatorId();
  if (access.creatorId === null) return access.response;
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "A valid preference id is required." }, { status: 400 });
  }
  try {
    const deleted = await removeCreatorStylePreference(access.creatorId, id);
    if (!deleted) return NextResponse.json({ error: "Preference not found." }, { status: 404 });
    return NextResponse.json({ removed: true });
  } catch {
    console.error("Could not remove a Creator style preference.");
    return NextResponse.json({ error: "Creator preference could not be removed." }, { status: 503 });
  }
}