import { NextResponse } from "next/server";
import { isPublishedCreator } from "@/lib/creatorPlatform";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const result = await getDb().query(
      `SELECT c.display_name, c.slug, p.short_line, p.presence_line, p.hero_media_reference,
              p.publication_status
       FROM creators c JOIN creator_profiles p ON p.creator_id = c.id
       ORDER BY c.display_name, c.id LIMIT 100`,
    );
    return NextResponse.json({ creators: result.rows.filter((raw) => {
      const row = raw as Record<string, unknown>;
      return isPublishedCreator(row.publication_status);
    }).map((raw) => {
      const row = raw as Record<string, unknown>;
      return {
        displayName: row.display_name, slug: row.slug, shortLine: row.short_line,
        presenceLine: row.presence_line, heroMediaReference: row.hero_media_reference,
      };
    }) }, { headers: { "Cache-Control": "no-store" } });
  } catch { return NextResponse.json({ error: "Creator discovery is temporarily unavailable." }, { status: 503 }); }
}