import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { subscriberForUser } from "@/lib/actor";
import { canViewCreatorMediaReference, hasActiveEntitlementFor } from "@/lib/creatorPlatform";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(slug)) return NextResponse.json({ error: "Creator not found." }, { status: 404 });
  try {
    const profileResult = await getDb().query(
      `SELECT c.id, c.display_name, c.slug, p.bio, p.short_line, p.presence_line,
              p.hero_media_reference, p.publication_status,
              t.monthly_price_cents, t.currency, t.invitation_copy, t.cta_copy, t.active AS treat_active
       FROM creators c JOIN creator_profiles p ON p.creator_id = c.id
       LEFT JOIN creator_treats t ON t.creator_id = c.id
       WHERE c.slug = $1 AND p.publication_status = 'PUBLISHED'`,
      [slug],
    );
    const profile = profileResult.rows[0] as Record<string, unknown> | undefined;
    if (!profile) return NextResponse.json({ error: "Creator not found." }, { status: 404 });

    const { userId } = await auth();
    const subscriber = userId ? await subscriberForUser(userId) : null;
    let entitled = false;
    let relationshipId: string | null = null;
    if (subscriber) {
      const [entitlementResult, relationshipResult] = await Promise.all([
        getDb().query(
          `SELECT creator_id, subscriber_id, status FROM relationship_subscriptions
           WHERE creator_id = $1 AND subscriber_id = $2 AND status = 'ACTIVE'`,
          [profile.id, subscriber.subscriberId],
        ),
        getDb().query(
          "SELECT id FROM relationships WHERE creator_id = $1 AND subscriber_id = $2",
          [profile.id, subscriber.subscriberId],
        ),
      ]);
      entitled = hasActiveEntitlementFor(
        entitlementResult.rows.map((row) => {
          const item = row as { creator_id: string; subscriber_id: string; status: string };
          return { creatorId: item.creator_id, subscriberId: item.subscriber_id, status: item.status };
        }),
        subscriber.subscriberId,
        String(profile.id),
      );
      relationshipId = (relationshipResult.rows[0] as { id: string } | undefined)?.id ?? null;
    }
    const contentResult = await getDb().query(
      `SELECT id, media_type, media_reference, caption, teaser, visibility, specific_relationship_id
       FROM creator_content_items
       WHERE creator_id = $1 AND publication_state = 'PUBLISHED'
       ORDER BY sort_order, created_at DESC LIMIT 100`,
      [profile.id],
    );
    const content = contentResult.rows.flatMap((raw) => {
      const item = raw as Record<string, unknown>;
      const visibility = String(item.visibility) as "PUBLIC" | "SUBSCRIBER" | "APP_ELIGIBLE" | "SPECIFIC_RELATIONSHIP" | "HUMAN_ONLY";
      const specific = visibility === "SPECIFIC_RELATIONSHIP";
      if (visibility === "HUMAN_ONLY" || visibility === "APP_ELIGIBLE") return [];
      let matchesSpecificRelationship = false;
      if (specific && subscriber && relationshipId) {
        // Relationship targeting is separately checked against the current subscriber.
        matchesSpecificRelationship = item.specific_relationship_id === relationshipId;
      }
      const canView = canViewCreatorMediaReference({
        visibility, published: true, entitled,
        isSpecificRelationship: specific, matchesSpecificRelationship,
      });
      return [{
        id: item.id,
        mediaType: item.media_type,
        caption: item.caption,
        teaser: item.teaser,
        visibility,
        locked: !canView,
        ...(canView ? { mediaReference: item.media_reference } : {}),
      }];
    });
    return NextResponse.json({
      profile: {
        creatorId: profile.id, displayName: profile.display_name, slug: profile.slug, bio: profile.bio,
        shortLine: profile.short_line, presenceLine: profile.presence_line,
        heroMediaReference: profile.hero_media_reference,
      },
      treat: profile.treat_active ? {
        monthlyPriceCents: profile.monthly_price_cents, currency: profile.currency,
        invitationCopy: profile.invitation_copy, ctaCopy: profile.cta_copy,
      } : null,
      content, entitled,
      developmentPreview: subscriber?.developmentPreview ?? false,
      storageConnected: false,
    }, { headers: { "Cache-Control": "no-store", "Vary": "Cookie" } });
  } catch {
    return NextResponse.json({ error: "Creator profile is temporarily unavailable." }, { status: 503 });
  }
}