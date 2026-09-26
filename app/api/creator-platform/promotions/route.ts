import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { accessErrorResponse, requireCreator } from "@/lib/actor";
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
      regularTreat: treat ? {
        monthlyPriceCents: Number(treat.monthly_price_cents),
        currency: String(treat.currency),
        active: Boolean(treat.active),
      } : null,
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
    const db = getDb();
    const treatResult = await db.query(
      `SELECT monthly_price_cents, currency, active
       FROM creator_treats WHERE creator_id = $1`,
      [creatorId],
    );
    const treat = treatResult.rows[0] as Record<string, unknown> | undefined;
    if (!treat || !treat.active) {
      return NextResponse.json({ error: "Save and enable your regular Creator Treat before adding an offer." }, { status: 409 });
    }
    const regularPrice = Number(treat.monthly_price_cents);
    if (Number(body.promotionalPriceCents) >= regularPrice) {
      return NextResponse.json({ error: "The offer price must be lower than your regular monthly price." }, { status: 400 });
    }
    const startTime = startsAt ? new Date(startsAt) : new Date();
    if (endsAt && new Date(endsAt).getTime() <= startTime.getTime()) {
      return NextResponse.json({ error: "The end date must be after the start date." }, { status: 400 });
    }
    const result = await db.query(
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
        body.active === false ? "DISABLED" : "ACTIVE",
        body.invitationCopy.trim(),
        body.ctaCopy.trim(),
        body.copyOrigin,
        body.promotionalPriceCents,
        regularPrice,
        treat.currency,
        body.type === "FIRST_MONTH" ? "NEVER_PAID" : "PREVIOUSLY_PAID_INACTIVE",
        startsAt,
        endsAt,
        body.redemptionLimit ?? null,
      ],
    );
    return NextResponse.json(
      { promotion: mapCreatorPromotionRow(result.rows[0] as Record<string, unknown>) },
      { status: 201, headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "23505") {
      return NextResponse.json({ error: "Pause the existing active offer of this type before enabling another." }, { status: 409 });
    }
    return NextResponse.json({ error: "The offer could not be saved." }, { status: 503 });
  }
}