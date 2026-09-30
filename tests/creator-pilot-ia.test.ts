import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import {
  creatorPlatformNavigationFor,
  creatorPlatformNavigationGroupsFor,
} from "../lib/creatorPlatformNavigation";

function source(path: string) {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

test("Creator navigation groups existing routes around relationship work and audience creation", () => {
  const groups = creatorPlatformNavigationGroupsFor("creator");
  assert.deepEqual(groups.map(({ label }) => label), [
    "Relationship work",
    "Audience & creation",
    "Creator controls",
    "More",
  ]);
  assert.deepEqual(groups.flatMap(({ items }) => items.map(({ href }) => href)), [
    "/creator/dashboard",
    "/creator/platform",
    "/creator/content",
    "/creator/profile",
    "/creator/twin",
    "/creator/presence",
    "/creator/treat",
    "/creator/gifts",
    "/creator/preview",
    "/creator/brain",
  ]);
  assert.equal(
    groups.find(({ id }) => id === "more")?.items.find(({ href }) => href === "/creator/brain")?.label,
    "Relationship Brain · Lab",
  );
  assert.deepEqual(creatorPlatformNavigationFor("subscriber"), []);

  const navigation = source("components/creator-platform/CreatorStudioNavigation.tsx");
  assert.match(navigation, /aria-label="Creator workspace"/);
  assert.match(navigation, /aria-current=/);
  assert.match(navigation, /creatorPlatformNavigationGroupsFor/);
});

test("Creator dashboard puts replies needing the Creator first, then relationship continuity and summaries", () => {
  const dashboard = source("app/creator/dashboard/page.tsx");
  const orderedSections = [
    dashboard.indexOf('aria-labelledby="needs-title"'),
    dashboard.indexOf("\n        <WhileAwaySection"),
    dashboard.indexOf("CreatorPlatformHome summaryOnly"),
    dashboard.indexOf('aria-label="At a glance"'),
    dashboard.indexOf("creatorLower"),
  ];

  assert.ok(orderedSections.every((index) => index >= 0));
  assert.deepEqual([...orderedSections].sort((a, b) => a - b), orderedSections);
});

test("Audience Demand precedes commercial summaries on both Creator home surfaces", () => {
  const home = source("components/creator-platform/CreatorPlatformHome.tsx");
  const summaryOnlyStart = home.indexOf("if (summaryOnly)");
  const summaryOnlyDemand = home.indexOf("<AudienceDemandSection", summaryOnlyStart);
  const summaryOnlyEconomy = home.indexOf("<h2>Your relationship economy</h2>", summaryOnlyDemand);
  const fullViewStart = home.lastIndexOf("return <div className={styles.stack}>");
  const fullViewDemand = home.indexOf("<AudienceDemandSection", fullViewStart);
  const fullViewEconomy = home.indexOf("<h2>Your relationship economy</h2>", fullViewDemand);

  for (const index of [summaryOnlyStart, summaryOnlyDemand, summaryOnlyEconomy, fullViewStart, fullViewDemand, fullViewEconomy]) {
    assert.ok(index >= 0);
  }
  assert.ok(summaryOnlyDemand < summaryOnlyEconomy);
  assert.ok(fullViewDemand < fullViewEconomy);
  assert.match(home, /href="\/creator\/content"/);
  assert.match(home, /No unmet content demand yet\./);
  assert.match(home, /href="\/creator\/personas"/);
  assert.match(home, /Explore Twin personas/);
});