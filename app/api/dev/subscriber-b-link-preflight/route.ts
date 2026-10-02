import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { readSubscriberBPreflight } from "@/lib/subscriberBLinkPreflight";
import { readSubscriberBReassignmentPreflight } from "@/lib/subscriberBReassignment";

export const dynamic = "force-dynamic";

export async function GET() {
  if (process.env.NODE_ENV !== "development") {
    return new NextResponse(null, { status: 404 });
  }

  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ status: "UNAUTHENTICATED" }, { status: 401 });
  }

  const client = await getDb().connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const report = {
      ...await readSubscriberBPreflight(client, userId),
      reassignment: await readSubscriberBReassignmentPreflight(client, userId),
    };
    await client.query("COMMIT");
    console.info("[dev-subscriber-b-link-preflight]", JSON.stringify(report));
    return NextResponse.json(report, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    await client.query("ROLLBACK").catch(() => undefined);
    console.error("Subscriber B link preflight failed without changing data.");
    return NextResponse.json(
      { status: "ERROR", linkCreated: false },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  } finally {
    client.release();
  }
}