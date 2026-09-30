import { NextResponse } from "next/server";
import { accessErrorResponse, requireCreator } from "@/lib/actor";
import {
  assertCreatorOwnsResource, isConversationReady, isPublishedCreator,
  isValidMediaReference, normalizeCreatorSlug,
} from "@/lib/creatorPlatform";
import { getDb } from "@/lib/db";
import {
  isPublicProtectedMediaHero,
  protectedMediaHeroAccessQuery,
  protectedMediaIdFromReference,
  type ProtectedMediaHeroAccessRecord,
} from "@/lib/protectedMedia";

export const dynamic = "force-dynamic";

function errorResponse(error: unknown) {
  return accessErrorResponse(error) ?? NextResponse.json({ error: "Creator profile unavailable." }, { status: 503 });
}

export async function GET() {
  try {
    const { creatorId } = await requireCreator();
    const result = await getDb().query(
      `SELECT c.id, c.display_name, c.slug, COALESCE(p.bio, '') AS bio,
          COALESCE(p.short_line, '') AS short_line,
          COALESCE(p.presence_line, 'Here, when I can be.') AS presence_line,
          p.hero_media_reference,
          COALESCE(p.publication_status, 'DRAFT') AS publication_status,
          EXISTS (
            SELECT 1 FROM creator_personas persona
            WHERE persona.creator_id = c.id AND persona.active
          ) AS has_active_persona
       FROM creators c LEFT JOIN creator_profiles p ON p.creator_id = c.id
       WHERE c.id = $1`,
      [creatorId],
    );
    const row = result.rows[0] as Record<string, unknown> | undefined;
    if (!row) return NextResponse.json({ error: "Creator profile not found." }, { status: 404 });
    return NextResponse.json({
      profile: {
        creatorId: row.id, displayName: row.display_name, slug: row.slug ?? "",
        bio: row.bio, shortLine: row.short_line, presenceLine: row.presence_line,
        heroMediaReference: row.hero_media_reference, publicationStatus: row.publication_status,
      },
       readiness: {
         hasActivePersona: row.has_active_persona === true,
         conversationReady: isConversationReady(row.publication_status, [
           { active: row.has_active_persona === true },
         ]),
       },
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}

export async function PUT(request: Request) {
  let creatorId: string;
  try { ({ creatorId } = await requireCreator()); } catch (error) { return errorResponse(error); }
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request body." }, { status: 400 }); }
  const fields = ["displayName", "slug", "bio", "shortLine", "presenceLine", "heroMediaReference", "publicationStatus"];
  if (Object.keys(body).some((key) => !fields.includes(key)) ||
      typeof body.displayName !== "string" || body.displayName.trim().length < 1 || body.displayName.length > 120 ||
      typeof body.slug !== "string" || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(body.slug) ||
      normalizeCreatorSlug(body.slug) !== body.slug ||
      typeof body.bio !== "string" || body.bio.length > 3000 ||
      typeof body.shortLine !== "string" || body.shortLine.length > 180 ||
      typeof body.presenceLine !== "string" || body.presenceLine.length > 180 ||
      !(body.heroMediaReference === null || (typeof body.heroMediaReference === "string" && body.heroMediaReference.length <= 500)) ||
      (typeof body.heroMediaReference === "string" && body.heroMediaReference !== "" && !isValidMediaReference(body.heroMediaReference)) ||
      !["DRAFT", "PUBLISHED"].includes(String(body.publicationStatus))) {
    return NextResponse.json({ error: "Check the profile fields and try again." }, { status: 400 });
  }
  const db = getDb();
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const ownership = await client.query<{
      id: string; publication_status: string; has_active_persona: boolean;
    }>(
      `SELECT c.id, COALESCE(p.publication_status, 'DRAFT') AS publication_status,
              EXISTS (
                SELECT 1 FROM creator_personas persona
                WHERE persona.creator_id = c.id AND persona.active
              ) AS has_active_persona
       FROM creators c LEFT JOIN creator_profiles p ON p.creator_id = c.id
       WHERE c.id = $1`,
      [creatorId],
    );
    const currentProfile = ownership.rows[0];
    if (!currentProfile) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Creator profile not found." }, { status: 404 });
    }
    assertCreatorOwnsResource(creatorId, currentProfile.id);
    if (
      body.publicationStatus === "PUBLISHED" &&
      !isPublishedCreator(currentProfile.publication_status) &&
      !isConversationReady("PUBLISHED", [{ active: currentProfile.has_active_persona }])
    ) {
      await client.query("ROLLBACK");
      return NextResponse.json({
        error: "Set up at least one active Persona before publishing a profile for conversations.",
        code: "ACTIVE_PERSONA_REQUIRED",
      }, { status: 409 });
    }
    if (typeof body.heroMediaReference === "string") {
      const protectedMediaId = protectedMediaIdFromReference(body.heroMediaReference);
      if (protectedMediaId) {
        const heroMedia = await client.query<ProtectedMediaHeroAccessRecord>(
          protectedMediaHeroAccessQuery,
          [[protectedMediaId.toLowerCase()]],
        );
        const record = heroMedia.rows[0];
        if (record && !isPublicProtectedMediaHero(body.heroMediaReference, creatorId, record)) {
          await client.query("ROLLBACK");
          return NextResponse.json({
            error: "Choose published public media for the profile hero.",
          }, { status: 400 });
        }
      }
    }
    await client.query(
      `UPDATE creators SET display_name = $1, slug = $2 WHERE id = $3`,
      [body.displayName.trim(), body.slug, creatorId],
    );
    await client.query(
      `INSERT INTO creator_profiles
         (creator_id, bio, short_line, presence_line, hero_media_reference, publication_status, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, now())
       ON CONFLICT (creator_id) DO UPDATE SET
         bio = EXCLUDED.bio, short_line = EXCLUDED.short_line,
         presence_line = EXCLUDED.presence_line,
         hero_media_reference = EXCLUDED.hero_media_reference,
         publication_status = EXCLUDED.publication_status, updated_at = now()`,
      [creatorId, body.bio.trim(), body.shortLine.trim(), body.presenceLine.trim(),
        body.heroMediaReference?.trim() || null, body.publicationStatus],
    );
    await client.query("COMMIT");
    return NextResponse.json({ saved: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    if ((error as { code?: string }).code === "23505") {
      return NextResponse.json({ error: "That profile address is already in use." }, { status: 409 });
    }
    return errorResponse(error);
  } finally { client.release(); }
}