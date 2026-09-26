import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { accessErrorResponse, requireCreator } from "@/lib/actor";
import {
  mapCreatorTreatAvailability,
  prepareCreatorPromotion,
} from "@/lib/creatorPromotionAvailability";
import { getDb } from "@/lib/db";
import { mapCreatorPromotionRow } from "@/lib/creatorPromotions";

export const dynamic = "force-dynamic";

const allowedKeys = [
  "type", "invitationCopy", "ctaCopy", "copyOrigin", "promotionalPriceCents",
  "startsAt", "endsAt", "redemptionLimit", "active",
];

function parseOptionalDate(value: unknown): string | null | undefined {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") return undefined;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : undefined;
}

export async function GET() {
  try {
    const { creatorId } = await requireCreator();
    const db = getDb();
    const [treatResult, promotionResult] = await Promise.all([
      db.query(
        `SELECT monthly_price_cents, currency, active
         FROM creator_treats WHERE creator_id = $1`,
        [creatorId],
      ),
      db.query(
        `SELECT * FROM creator_promotions
         WHERE creator_id = $1 ORDER BY created_at DESC, id DESC`,
        [creatorId],
      ),
    ]);
    const treat = treatResult.rows[0] as Record<string, unknown> | undefined;
    return NextResponse.json({
      regularTreat: treat ? mapCreatorTreatAvailability(treat) : null,
      promotions: promotionResult.rows.map((row) => mapCreatorPromotionRow(row as Record<string, unknown>)),
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json(
      { error: "Offers are temporarily unavailable." },
      { status: 503 },
    );
  }
}

export async function POST(request: Request) {
  let creatorId: string;
  try { ({ creatorId } = await requireCreator()); } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json({ error: "Creator access unavailable." }, { status: 503 });
  }
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  const startsAt = parseOptionalDate(body.startsAt);
  const endsAt = parseOptionalDate(body.endsAt);
  const allowed = new Set(allowedKeys);
  if (
    Object.keys(body).some((key) => !allowed.has(key)) ||
    (body.type !== "FIRST_MONTH" && body.type !== "COME_BACK") ||
    typeof body.invitationCopy !== "string" || body.invitationCopy.trim().length < 1 || body.invitationCopy.length > 240 ||
    typeof body.ctaCopy !== "string" || body.ctaCopy.trim().length < 1 || body.ctaCopy.length > 80 ||
    (body.copyOrigin !== "CREATOR_APPROVED_SUGGESTION" && body.copyOrigin !== "CREATOR_AUTHORED") ||
    !Number.isInteger(body.promotionalPriceCents) ||
    Number(body.promotionalPriceCents) < 100 || Number(body.promotionalPriceCents) > 100000 ||
    (startsAt === undefined) || (endsAt === undefined) ||
    (body.redemptionLimit !== undefined && body.redemptionLimit !== null &&
      (!Number.isInteger(body.redemptionLimit) || Number(body.redemptionLimit) < 1 || Number(body.redemptionLimit) > 1000000)) ||
    (body.active !== undefined && typeof body.active !== "boolean")
  ) {
    return NextResponse.json({ error: "Check the offer details and try again." }, { status: 400 });
  }
  try {
    const client = await getDb().connect();
    try {
      await client.query("BEGIN");
      const treatResult = await client.query(
        `SELECT monthly_price_cents, currency, active
         FROM creator_treats WHERE creator_id = $1 FOR UPDATE`,
        [creatorId],
      );
      const treatRow = treatResult.rows[0] as Record<string, unknown> | undefined;
      const treat = treatRow ? mapCreatorTreatAvailability(treatRow) : null;
      const preparedPromotion = prepareCreatorPromotion(treat, {
        type: body.type,
        promotionalPriceCents: Number(body.promotionalPriceCents),
        active: body.active !== false,
      });
      if (!preparedPromotion.available) {
        await client.query("ROLLBACK");
        return NextResponse.json({ error: preparedPromotion.error }, { status: preparedPromotion.status });
      }
      const startTime = startsAt ? new Date(startsAt) : new Date();
      if (endsAt && new Date(endsAt).getTime() <= startTime.getTime()) {
        await client.query("ROLLBACK");
        return NextResponse.json({ error: "The end date must be after the start date." }, { status: 400 });
      }
      const result = await client.query(
        `INSERT INTO creator_promotions (
           id, creator_id, promotion_type, status, invitation_copy, cta_copy, copy_origin,
           promotional_price_cents, normal_monthly_price_cents, currency, eligibility_rule,
           starts_at, ends_at, redemption_limit
         ) VALUES (
           $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,
           COALESCE($12::timestamptz, now()),$13,$14
         ) RETURNING *`,
        [
          randomUUID(),
          creatorId,
          body.type,
          preparedPromotion.status,
          body.invitationCopy.trim(),
          body.ctaCopy.trim(),
          body.copyOrigin,
          body.promotionalPriceCents,
          preparedPromotion.normalMonthlyPriceCents,
          preparedPromotion.currency,
          preparedPromotion.eligibilityRule,
          startsAt,
          endsAt,
          body.redemptionLimit ?? null,
        ],
      );
      await client.query("COMMIT");
      return NextResponse.json(
        { promotion: mapCreatorPromotionRow(result.rows[0] as Record<string, unknown>) },
        { status: 201, headers: { "Cache-Control": "no-store" } },
      );
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "23505") {
      return NextResponse.json({ error: "Pause the existing active offer of this type before enabling another." }, { status: 409 });
    }
    return NextResponse.json({ error: "The offer could not be saved." }, { status: 503 });
  }
}