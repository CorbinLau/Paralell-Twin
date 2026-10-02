import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  evaluateSubscriberBReassignment,
  SUBSCRIBER_B_REASSIGNMENT_TARGET,
  type SubscriberBReassignmentState,
} from "../lib/subscriberBReassignment";

// Pure model fixtures only: no Clerk sessions, tokens, or live database connections.
function baseline(): SubscriberBReassignmentState {
  const created_at = "2026-09-24T14:02:40.783Z";
  const created_at_exact = "2026-09-24 14:02:40.783817+00";
  return {
    links: [
      { auth_user_id: "unit-creator-a", creator_id: "beta-fixture-creator-a", subscriber_id: null, fingerprint: "8b5140631824660a", created_at, created_at_exact },
      { auth_user_id: "unit-creator-b", creator_id: "beta-fixture-creator-b", subscriber_id: null, fingerprint: "547db132f1950e29", created_at, created_at_exact },
      { auth_user_id: "unit-subscriber-a", creator_id: null, subscriber_id: "beta-fixture-subscriber-a", fingerprint: "198600f833199d47", created_at, created_at_exact },
      { auth_user_id: "unit-source-subscriber-b", creator_id: null, subscriber_id: "beta-fixture-subscriber-b", fingerprint: "38177b32f7f2a9d3", created_at, created_at_exact },
    ],
    targetLinks: [],
    relationships: [
      { id: "beta-fixture-relationship-a", creator_id: "beta-fixture-creator-a", subscriber_id: "beta-fixture-subscriber-a", slug: "beta-a" },
      { id: "beta-fixture-relationship-b", creator_id: "beta-fixture-creator-b", subscriber_id: "beta-fixture-subscriber-b", slug: "beta-b" },
      { id: "df5e29ee-98df-4e2d-82a0-f3c2da400e73", creator_id: "platform-review-creator-a", subscriber_id: "beta-fixture-subscriber-b", slug: "sample-mira" },
    ],
  };
}

test("only the approved unlinked identity and exact audited Subscriber B baseline may reassign", () => {
  const state = baseline();
  const before = JSON.stringify(state);
  const report = evaluateSubscriberBReassignment(state, SUBSCRIBER_B_REASSIGNMENT_TARGET);
  assert.equal(report.status, "PASS");
  assert.ok(Object.values(report.checks).every(Boolean));
  assert.equal(report.linkReassigned, false);
  assert.equal(report.role, null);
  assert.equal(JSON.stringify(state), before);
  assert.doesNotMatch(JSON.stringify(report), /unit-source-subscriber-b|auth_user_id/);
});

const driftCases: [string, (state: SubscriberBReassignmentState) => void][] = [
  ["target already linked", (state) => { state.targetLinks = [{ ...state.links[2] }]; }],
  ["Subscriber A changed", (state) => { state.links[2].fingerprint = "0000000000000000"; }],
  ["Creator A changed", (state) => { state.links[0].fingerprint = "0000000000000000"; }],
  ["Creator B changed", (state) => { state.links[1].fingerprint = "0000000000000000"; }],
  ["old Subscriber B identity changed", (state) => { state.links[3].fingerprint = "0000000000000000"; }],
  ["Subscriber B missing", (state) => { state.links.pop(); }],
  ["Subscriber B duplicated", (state) => { state.links.push({ ...state.links[3] }); }],
  ["Subscriber B mixed role", (state) => { state.links[3].creator_id = "beta-fixture-creator-b"; }],
  ["source timestamp changed", (state) => { state.links[3].created_at = "2026-09-25T00:00:00Z"; }],
  ["relationship A changed", (state) => { state.relationships[0].subscriber_id = "another-subscriber"; }],
  ["relationship B changed", (state) => { state.relationships[1].creator_id = "beta-fixture-creator-a"; }],
  ["Mira relationship removed", (state) => { state.relationships.pop(); }],
  ["extra Subscriber B relationship", (state) => { state.relationships.push({ ...state.relationships[2], id: "unit-extra" }); }],
];
for (const [name, mutate] of driftCases) {
  test(`reassignment stops without writing when ${name}`, () => {
    const state = baseline();
    mutate(state);
    const report = evaluateSubscriberBReassignment(state, SUBSCRIBER_B_REASSIGNMENT_TARGET);
    assert.equal(report.status, "STOP");
    assert.equal(report.linkReassigned, false);
  });
}

test("a different signed-in fingerprint cannot become the reassignment target", () => {
  assert.equal(evaluateSubscriberBReassignment(baseline(), "0000000000000000").status, "STOP");
});

test("Account identifies an already reassigned identity without permitting a second reassignment", () => {
  const state = baseline();
  state.links[3].fingerprint = SUBSCRIBER_B_REASSIGNMENT_TARGET;
  state.links[3].auth_user_id = "unit-current-subscriber-b";
  state.targetLinks = [{ ...state.links[3] }];
  const report = evaluateSubscriberBReassignment(state, SUBSCRIBER_B_REASSIGNMENT_TARGET);
  assert.equal(report.status, "LINKED");
  assert.equal(report.role, "subscriber");
  assert.ok(Object.values(report.checks).every(Boolean));
  assert.equal(report.linkReassigned, false);
});

test("the real flow retains auth, development, origin, transaction and one-row guards", () => {
  const route = readFileSync("app/api/dev/subscriber-b-link/route.ts", "utf8");
  const helper = readFileSync("lib/subscriberBReassignment.ts", "utf8");
  const transaction = readFileSync("lib/subscriberBReassignmentTransaction.ts", "utf8");
  const preflight = readFileSync("app/api/dev/subscriber-b-link-preflight/route.ts", "utf8");
  const ui = readFileSync("components/SubscriberBLinkOperatorFlow.tsx", "utf8");
  assert.ok(route.indexOf('process.env.NODE_ENV !== "development"') < route.indexOf("await auth()"));
  assert.match(route, /sameOriginRequest\(request\)/);
  assert.match(route, /const \{ userId \} = await auth\(\)/);
  assert.match(route, /userFingerprint !== body.expectedFingerprint/);
  assert.match(route, /body.expectedFingerprint !== SUBSCRIBER_B_REASSIGNMENT_TARGET/);
  assert.match(route, /BEGIN ISOLATION LEVEL SERIALIZABLE/);
  assert.match(route, /LOCK TABLE account_links IN SHARE ROW EXCLUSIVE MODE/);
  assert.match(route, /reassignSubscriberBLink\(client, userId, setStage\)/);
  assert.match(route, /commit: report.status === "REASSIGNED"/);
  assert.match(transaction, /BEGIN ISOLATION LEVEL SERIALIZABLE/);
  assert.match(transaction, /LOCK TABLE account_links IN SHARE ROW EXCLUSIVE MODE/);
  assert.match(transaction, /await client.query\("COMMIT"\)/);
  assert.match(helper, /UPDATE account_links SET auth_user_id = \$1/);
  assert.match(helper, /WHERE auth_user_id = \$2 AND subscriber_id = \$3 AND creator_id IS NULL AND created_at = \$4/);
  assert.match(helper, /updated.rows.length !== 1/);
  assert.match(helper, /JSON.stringify\(before.relationships\) !== JSON.stringify\(after.relationships\)/);
  assert.match(helper, /source.created_at_exact/);
  assert.match(helper, /created_at::text AS created_at_exact/);
  assert.match(helper, /created_at = \$4::timestamptz/);
  assert.doesNotMatch(helper, /\b(?:INSERT|DELETE|CREATE|ALTER|DROP)\b|relationship_subscriptions|UPDATE relationships/);
  assert.match(preflight, /REPEATABLE READ READ ONLY/);
  assert.match(preflight, /readSubscriberBReassignmentPreflight\(client, userId\)/);
  assert.match(ui, /action: "reassign"/);
  assert.match(ui, /preflight\?\.reassignment\?\.status !== "PASS"/);
  assert.match(ui, /\/api\/chat\/messages\?relationship=beta-b", 200/);
  assert.match(ui, /\/api\/chat\/messages\?relationship=beta-a", 404/);
  assert.doesNotMatch(ui, /createDevSubscriberReviewToken|creatorPreview=1/);
});