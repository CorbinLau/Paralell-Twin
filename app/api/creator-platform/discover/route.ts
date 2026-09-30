import { NextResponse } from "next/server";
import { isPublishedCreator } from "@/lib/creatorPlatform";
import { getDb } from "@/lib/db";
import {
  projectPublicHeroMediaReference,
  protectedMediaHeroAccessQuery,
  protectedMediaIdFromReference,
  type ProtectedMediaHeroAccessRecord,
} from "@/lib/protectedMedia";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const result = await getDb().query(
      `SELECT c.id AS creator_id, c.display_name, c.slug, p.short_line, p.presence_line,
              p.hero_media_reference,
              p.publication_status
       FROM creators c JOIN creator_profiles p ON p.creator_id = c.id
       ORDER BY c.display_name, c.id LIMIT 100`,
    );
    const publishedCreators = result.rows.filter((raw) => {
      const row = raw as Record<string, unknown>;
      return isPublishedCreator(row.publication_status);
    });
    const heroMediaIds = [...new Set(publishedCreators.flatMap((raw) => {
      const row = raw as Record<string, unknown>;
      return typeof row.hero_media_reference === "string"
        ? [protectedMediaIdFromReference(row.hero_media_reference)]
            .filter((id): id is string => id !== null)
            .map((id) => id.toLowerCase())
        : [];
    }))];
    const heroAccessResult = heroMediaIds.length > 0
      ? await getDb().query<ProtectedMediaHeroAccessRecord>(
          protectedMediaHeroAccessQuery,
          [heroMediaIds],
        )
      : null;
    const heroAccessById = new Map(
      (heroAccessResult?.rows ?? []).map((record) => [record.id.toLowerCase(), record]),
    );
    return NextResponse.json({ creators: publishedCreators.map((raw) => {
      const row = raw as Record<string, unknown>;
      const reference = row.hero_media_reference;
      const mediaId = typeof reference === "string"
        ? protectedMediaIdFromReference(reference)
        : null;
      return {
        displayName: row.display_name, slug: row.slug, shortLine: row.short_line,
        presenceLine: row.presence_line,
        heroMediaReference: projectPublicHeroMediaReference(
          reference,
          String(row.creator_id),
          mediaId ? heroAccessById.get(mediaId.toLowerCase()) ?? null : null,
        ),
      };
    }) }, { headers: { "Cache-Control": "no-store" } });
  } catch { return NextResponse.json({ error: "Creator discovery is temporarily unavailable." }, { status: 503 }); }
}