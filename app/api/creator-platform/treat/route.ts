import { NextResponse } from "next/server";
import { accessErrorResponse, requireCreator } from "@/lib/actor";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

const defaults = { monthlyPriceCents: 1499, currency: "USD", invitationCopy: "", ctaCopy: "Stay a little closer", active: true };

export async function GET() {
  try {
    const { creatorId } = await requireCreator();
    const result = await getDb().query(
      `SELECT monthly_price_cents, currency, invitation_copy, cta_copy, active
       FROM creator_treats WHERE creator_id = $1`,
      [creatorId],
    );
    const row = result.rows[0] as Record<string, unknown> | undefined;
    return NextResponse.json({ treat: row ? {
      monthlyPriceCents: row.monthly_price_cents, currency: row.currency,
      invitationCopy: row.invitation_copy, ctaCopy: row.cta_copy, active: row.active,
    } : defaults }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json({ error: "Creator Treat unavailable." }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  let creatorId: string;
  try { ({ creatorId } = await requireCreator()); } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json({ error: "Creator access unavailable." }, { status: 503 });
  }
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request body." }, { status: 400 }); }
  if (Object.keys(body).some((key) => !["monthlyPriceCents", "currency", "invitationCopy", "ctaCopy", "active"].includes(key)) ||
      !Number.isInteger(body.monthlyPriceCents) || Number(body.monthlyPriceCents) < 100 || Number(body.monthlyPriceCents) > 100000 ||
      body.currency !== "USD" ||
      typeof body.invitationCopy !== "string" || body.invitationCopy.length > 240 ||
      typeof body.ctaCopy !== "string" || body.ctaCopy.trim().length < 1 || body.ctaCopy.length > 80 ||
      typeof body.active !== "boolean") {
    return NextResponse.json({ error: "Use a price from $1.00 to $1,000.00 and check the Treat copy." }, { status: 400 });
  }
  try {
    await getDb().query(
      `INSERT INTO creator_treats
         (creator_id, monthly_price_cents, currency, invitation_copy, cta_copy, active, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,now())
       ON CONFLICT (creator_id) DO UPDATE SET
         monthly_price_cents = EXCLUDED.monthly_price_cents, currency = EXCLUDED.currency,
         invitation_copy = EXCLUDED.invitation_copy, cta_copy = EXCLUDED.cta_copy,
         active = EXCLUDED.active, updated_at = now()`,
      [creatorId, body.monthlyPriceCents, body.currency, body.invitationCopy.trim(), body.ctaCopy.trim(), body.active],
    );
    return NextResponse.json({ saved: true });
  } catch { return NextResponse.json({ error: "Creator Treat could not be saved." }, { status: 503 }); }
}