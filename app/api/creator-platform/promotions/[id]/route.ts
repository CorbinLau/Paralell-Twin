import { NextResponse } from "next/server";
import { accessErrorResponse, requireCreator } from "@/lib/actor";
import { getDb } from "@/lib/db";
import { mapCreatorPromotionRow } from "@/lib/creatorPromotions";

export const dynamic = "force-dynamic";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  let creatorId: string;
  try { ({ creatorId } = await requireCreator()); } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json({ error: "Creator access unavailable." }, { status: 503 });
  }
  const { id } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "Offer not found." }, { status: 404 });
  }
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (Object.keys(body).length !== 1 || typeof body.active !== "boolean") {
    return NextResponse.json({ error: "Choose whether this offer is active." }, { status: 400 });
  }
  try {
    const client = await getDb().connect();
    try {
      await client.query("BEGIN");
      let currentRegularPrice: number | null = null;
      if (body.active) {
        const treatResult = await client.query(
          "SELECT monthly_price_cents, active FROM creator_treats WHERE creator_id = $1 FOR UPDATE",
          [creatorId],
        );
        const treat = treatResult.rows[0] as { monthly_price_cents: number; active: boolean } | undefined;
        if (!treat?.active) {
          await client.query("ROLLBACK");
          return NextResponse.json({ error: "Enable your regular Creator Treat before enabling this offer." }, { status: 409 });
        }
        const promotionResult = await client.query(
          `SELECT promotional_price_cents, ends_at, redemption_limit, redemptions_used
           FROM creator_promotions WHERE id = $1 AND creator_id = $2 FOR UPDATE`,
          [id, creatorId],
        );
        const promotion = promotionResult.rows[0] as {
          promotional_price_cents: number;
          ends_at: Date | string | null;
          redemption_limit: number | null;
          redemptions_used: number;
        } | undefined;
        if (!promotion) {
          await client.query("ROLLBACK");
          return NextResponse.json({ error: "Offer not found." }, { status: 404 });
        }
        currentRegularPrice = Number(treat.monthly_price_cents);
        if (Number(promotion.promotional_price_cents) >= currentRegularPrice) {
          await client.query("ROLLBACK");
          return NextResponse.json({ error: "This offer price must be lower than your current monthly price." }, { status: 409 });
        }
        const ended = promotion.ends_at !== null && new Date(promotion.ends_at).getTime() <= Date.now();
        const limitReached = promotion.redemption_limit !== null &&
          Number(promotion.redemptions_used) >= Number(promotion.redemption_limit);
        if (ended || limitReached) {
          await client.query("ROLLBACK");
          return NextResponse.json({ error: ended ? "This offer has ended and cannot be enabled." : "This offer has reached its claim limit." }, { status: 409 });
        }
      }
      const result = await client.query(
        `UPDATE creator_promotions
         SET status = $3,
             normal_monthly_price_cents = COALESCE($4, normal_monthly_price_cents),
             updated_at = now()
         WHERE id = $1 AND creator_id = $2 RETURNING *`,
        [id, creatorId, body.active ? "ACTIVE" : "DISABLED", currentRegularPrice],
      );
      if (!result.rows[0]) {
        await client.query("ROLLBACK");
        return NextResponse.json({ error: "Offer not found." }, { status: 404 });
      }
      await client.query("COMMIT");
      return NextResponse.json(
        { promotion: mapCreatorPromotionRow(result.rows[0] as Record<string, unknown>) },
        { headers: { "Cache-Control": "no-store" } },
      );
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "23505") {
      return NextResponse.json({ error: "Pause the other active offer of this type first." }, { status: 409 });
    }
    return NextResponse.json({ error: "The offer status could not be changed." }, { status: 503 });
  }
}