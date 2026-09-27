import { NextResponse } from "next/server";
import { accessErrorResponse, requireCreator } from "@/lib/actor";
import { validateCreatorGiftMenuPayload } from "@/lib/creatorGiftMenuModel";
import { getCreatorGiftMenu, replaceCreatorGiftMenuItems } from "@/lib/creatorGiftMenuStore";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const { creatorId } = await requireCreator();
    const menu = await getCreatorGiftMenu(creatorId);
    return NextResponse.json(menu, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json({ error: "Gift menu unavailable." }, { status: 503 });
  }
}

export async function PUT(request: Request) {
  let creatorId: string;
  try {
    ({ creatorId } = await requireCreator());
  } catch (error) {
    return accessErrorResponse(error) ?? NextResponse.json({ error: "Gift menu access is unavailable." }, { status: 503 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }
  const validation = validateCreatorGiftMenuPayload(body);
  if (!validation.ok) return NextResponse.json({ error: validation.error }, { status: 400 });

  const client = await getDb().connect();
  try {
    await client.query("BEGIN");
    await replaceCreatorGiftMenuItems(creatorId, validation.items, client);
    const menu = await getCreatorGiftMenu(creatorId, client);
    await client.query("COMMIT");
    return NextResponse.json(menu, { headers: { "Cache-Control": "no-store" } });
  } catch {
    await client.query("ROLLBACK").catch(() => undefined);
    return NextResponse.json({ error: "Gift menu could not be saved." }, { status: 503 });
  } finally {
    client.release();
  }
}