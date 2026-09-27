import { NextResponse } from "next/server";
import { accessErrorResponse, requireCreator } from "@/lib/actor";
import { activeCreatorGiftOptions } from "@/lib/creatorGiftMenuModel";
import { getCreatorGiftMenu } from "@/lib/creatorGiftMenuStore";
import { getDb } from "@/lib/db";
import { protectedMediaReference } from "@/lib/protectedMedia";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { creatorId } = await requireCreator();
    const [profileResult, contentResult, treatResult, giftMenu] = await Promise.all([
      getDb().query(
        `SELECT c.id, c.display_name, c.slug, COALESCE(p.bio, '') AS bio,
          COALESCE(p.short_line, '') AS short_line,
          COALESCE(p.presence_line, 'Here, when I can be.') AS presence_line,
          p.hero_media_reference, COALESCE(p.publication_status, 'DRAFT') AS publication_status
         FROM creators c LEFT JOIN creator_profiles p ON p.creator_id = c.id WHERE c.id = $1`,
        [creatorId],
      ),
      getDb().query(
        `SELECT i.id, i.media_type, i.media_reference, i.caption, i.teaser, i.visibility,
                i.publication_state, pm.id AS protected_media_id
         FROM creator_content_items i
         LEFT JOIN creator_protected_media pm
           ON pm.content_item_id = i.id AND pm.creator_id = i.creator_id
         WHERE i.creator_id = $1
         ORDER BY i.sort_order, i.created_at DESC`,
        [creatorId],
      ),
      getDb().query(
        `SELECT monthly_price_cents, currency, invitation_copy, cta_copy, active
         FROM creator_treats WHERE creator_id = $1`,
        [creatorId],
      ),
      getCreatorGiftMenu(creatorId),
    ]);
    const profile = profileResult.rows[0] as Record<string, unknown> | undefined;
    if (!profile) return NextResponse.json({ error: "Creator profile not found." }, { status: 404 });
    const treat = treatResult.rows[0] as Record<string, unknown> | undefined;
    return NextResponse.json({
      profile: {
        creatorId: profile.id, displayName: profile.display_name, slug: profile.slug,
        bio: profile.bio, shortLine: profile.short_line, presenceLine: profile.presence_line,
        heroMediaReference: profile.hero_media_reference, publicationStatus: profile.publication_status,
      },
      treat: treat ? {
        monthlyPriceCents: treat.monthly_price_cents, currency: treat.currency,
        invitationCopy: treat.invitation_copy, ctaCopy: treat.cta_copy, active: treat.active,
      } : null,
      content: contentResult.rows.map((raw) => {
        const row = raw as Record<string, unknown>;
        return {
          id: row.id, mediaType: row.media_type,
          mediaReference: row.protected_media_id == null
            ? row.media_reference
            : protectedMediaReference(String(row.protected_media_id)),
          caption: row.caption, teaser: row.teaser, visibility: row.visibility,
          publicationState: row.publication_state,
        };
      }),
      gifts: activeCreatorGiftOptions(giftMenu.items),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json({ error: "Preview unavailable." }, { status: 503 });
  }
}