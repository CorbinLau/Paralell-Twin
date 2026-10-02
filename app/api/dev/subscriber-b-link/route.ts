import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import {
  CREATOR_A_ID,
  CREATOR_B_ID,
  RELATIONSHIP_A_ID,
  SUBSCRIBER_A_ID,
  SUBSCRIBER_B_ID,
  identityFingerprint,
} from "@/lib/subscriberALinkPreflight";
import {
  RELATIONSHIP_B_ID,
  readSubscriberBPreflight,
  verifySubscriberBLink,
} from "@/lib/subscriberBLinkPreflight";
import { reassignSubscriberBLink, SUBSCRIBER_B_REASSIGNMENT_TARGET } from "@/lib/subscriberBReassignment";
import { runSubscriberBReassignmentTransaction } from "@/lib/subscriberBReassignmentTransaction";

export const dynamic = "force-dynamic";

function sameOriginRequest(request: Request) {
  const origin = request.headers.get("origin");
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0].trim();
  const requestHost = forwardedHost || request.headers.get("host");
  if (!origin || !requestHost) return false;
  try {
    return new URL(origin).host.toLowerCase() === requestHost.toLowerCase();
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "development") {
    return new NextResponse(null, { status: 404 });
  }
  if (!sameOriginRequest(request)) {
    return NextResponse.json({ status: "STOP", linkCreated: false }, { status: 403 });
  }

  let body: { expectedFingerprint?: unknown; action?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "STOP", linkCreated: false }, { status: 400 });
  }
  if (typeof body.expectedFingerprint !== "string" || !/^[a-f0-9]{16}$/.test(body.expectedFingerprint)) {
    return NextResponse.json({ status: "STOP", linkCreated: false }, { status: 400 });
  }
  if (body.action !== undefined && body.action !== "reassign") {
    return NextResponse.json({ status: "STOP", linkCreated: false }, { status: 400 });
  }
  if (body.action === "reassign" && body.expectedFingerprint !== SUBSCRIBER_B_REASSIGNMENT_TARGET) {
    return NextResponse.json({ status: "STOP", linkCreated: false, linkReassigned: false }, { status: 409 });
  }

  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ status: "UNAUTHENTICATED", linkCreated: false }, { status: 401 });
  }
  const userFingerprint = identityFingerprint(userId);
  if (userFingerprint !== body.expectedFingerprint) {
    return NextResponse.json(
      { status: "IDENTITY_CHANGED", authenticatedIdentityFingerprint: userFingerprint, linkCreated: false },
      { status: 409 },
    );
  }

  const client = await getDb().connect();
  if (body.action === "reassign") {
    const outcome = await runSubscriberBReassignmentTransaction(client, async (setStage) => {
      setStage("LOCK_FIXTURES");
      await client.query(
        "SELECT id FROM subscribers WHERE id = ANY($1::text[]) ORDER BY id FOR SHARE",
        [[SUBSCRIBER_A_ID, SUBSCRIBER_B_ID]],
      );
      await client.query(
        "SELECT id FROM creators WHERE id = ANY($1::text[]) ORDER BY id FOR SHARE",
        [[CREATOR_A_ID, CREATOR_B_ID]],
      );
      await client.query(
        `SELECT r.id FROM relationships r JOIN creators c ON c.id = r.creator_id
         WHERE r.id = ANY($1::text[]) OR r.subscriber_id = $2 FOR SHARE OF r, c`,
        [[RELATIONSHIP_A_ID, RELATIONSHIP_B_ID], SUBSCRIBER_B_ID],
      );
      const report = await reassignSubscriberBLink(client, userId, setStage);
      return { commit: report.status === "REASSIGNED", report };
    });
    if (outcome.kind === "failed") {
      console.error("[dev-subscriber-b-reassignment-failed]", outcome.diagnostic);
      return NextResponse.json(
        {
          status: "ERROR", linkCreated: false, linkReassigned: false,
          authenticatedIdentityFingerprint: userFingerprint, subscriberLinkFingerprint: null,
          role: null, checks: { reassignmentTransactionCompleted: false }, diagnostic: outcome.diagnostic,
        },
        { status: 500, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (outcome.kind === "committed") {
      console.info("[dev-subscriber-b-link-reassigned]", JSON.stringify(outcome.report));
    }
    return NextResponse.json(outcome.report, {
      status: outcome.kind === "committed" ? 200 : 409, headers: { "Cache-Control": "no-store" },
    });
  }

  let inTransaction = false;
  try {
    await client.query("BEGIN ISOLATION LEVEL SERIALIZABLE");
    inTransaction = true;
    await client.query("LOCK TABLE account_links IN SHARE ROW EXCLUSIVE MODE");
    await client.query(
      "SELECT id FROM subscribers WHERE id = ANY($1::text[]) ORDER BY id FOR SHARE",
      [[SUBSCRIBER_A_ID, SUBSCRIBER_B_ID]],
    );
    await client.query(
      "SELECT id FROM creators WHERE id = ANY($1::text[]) ORDER BY id FOR SHARE",
      [[CREATOR_A_ID, CREATOR_B_ID]],
    );
    await client.query(
      `SELECT r.id FROM relationships r
       JOIN creators c ON c.id = r.creator_id
       WHERE r.id = $1 FOR SHARE OF r, c`,
      [RELATIONSHIP_B_ID],
    );

    const preflight = await readSubscriberBPreflight(client, userId);
    if (
      preflight.status !== "PASS" ||
      preflight.authenticatedIdentityFingerprint !== body.expectedFingerprint
    ) {
      await client.query("ROLLBACK");
      inTransaction = false;
      return NextResponse.json(
        { ...preflight, linkCreated: false },
        { status: 409, headers: { "Cache-Control": "no-store" } },
      );
    }

    const inserted = await client.query<{ creator_id: string | null; subscriber_id: string | null }>(
      `INSERT INTO account_links (auth_user_id, creator_id, subscriber_id)
       VALUES ($1, NULL, $2)
       RETURNING creator_id, subscriber_id`,
      [userId, SUBSCRIBER_B_ID],
    );
    if (
      inserted.rows.length !== 1 ||
      inserted.rows[0].creator_id !== null ||
      inserted.rows[0].subscriber_id !== SUBSCRIBER_B_ID
    ) {
      await client.query("ROLLBACK");
      inTransaction = false;
      return NextResponse.json(
        { status: "STOP", linkCreated: false },
        { status: 409, headers: { "Cache-Control": "no-store" } },
      );
    }

    const verification = await verifySubscriberBLink(client, userId);
    if (verification.status !== "PASS") {
      await client.query("ROLLBACK");
      inTransaction = false;
      return NextResponse.json(
        { ...verification, linkCreated: false },
        { status: 409, headers: { "Cache-Control": "no-store" } },
      );
    }

    await client.query("COMMIT");
    inTransaction = false;
    const report = { ...verification, status: "LINKED", linkCreated: true };
    console.info("[dev-subscriber-b-link-created]", JSON.stringify(report));
    return NextResponse.json(report, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    if (inTransaction) await client.query("ROLLBACK").catch(() => undefined);
    console.error("Subscriber B link action stopped; transaction rolled back.");
    return NextResponse.json(
      { status: "ERROR", linkCreated: false },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  } finally {
    client.release();
  }
}