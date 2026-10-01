import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DISCOVER_VISUAL_TEST_FIXTURES } from "../components/creator-platform/discoverVisualTestFixtures";

function source(path: string) {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

test("Discover visual fixtures are eight isolated, non-interactive development-only cards", () => {
  assert.equal(DISCOVER_VISUAL_TEST_FIXTURES.length, 8);
  assert.equal(
    new Set(DISCOVER_VISUAL_TEST_FIXTURES.map((fixture) => fixture.displayName)).size,
    8,
  );
  assert.equal(
    new Set(DISCOVER_VISUAL_TEST_FIXTURES.map((fixture) => fixture.shortLine)).size,
    8,
  );
  assert.equal(
    new Set(DISCOVER_VISUAL_TEST_FIXTURES.map((fixture) => fixture.visualAspectRatio)).size,
    8,
    "each visual fixture should exercise a different public placeholder ratio",
  );

  for (const fixture of DISCOVER_VISUAL_TEST_FIXTURES) {
    assert.equal(fixture.testOnly, true);
    assert.doesNotMatch(fixture.displayName, /^Visual Test \d{2}$/);
    assert.ok(fixture.shortLine.length > 20);
    assert.ok(fixture.presenceLine.length > 10);
    assert.match(fixture.visualTone, /^#[0-9a-f]{6}$/i);
    assert.match(fixture.visualAspectRatio, /^\d+\s*\/\s*\d+$/);
    assert.ok(fixture.visualPattern >= 0 && fixture.visualPattern <= 3);
    assert.match(fixture.identityMark, /^[A-Z]{2}$/);
    for (const forbiddenField of [
      "slug",
      "id",
      "creatorId",
      "accountId",
      "relationshipId",
      "subscriptionId",
      "heroMediaReference",
      "privateMediaReference",
      "mediaId",
    ]) {
      assert.equal(
        Object.hasOwn(fixture, forbiddenField),
        false,
        `visual fixtures must not contain ${forbiddenField}`,
      );
    }
  }
});

test("visual fixture mode is explicit Development-only and skips the real Discover API", () => {
  const discovery = source("components/creator-platform/CreatorDiscovery.tsx");
  const guardIndex = discovery.indexOf("const testOnlyMode = process.env.NODE_ENV === \"development\"");
  const fixtureBranchIndex = discovery.indexOf("if (testOnlyMode) {", guardIndex);
  const liveFetchIndex = discovery.indexOf('fetch("/api/creator-platform/discover"');
  assert.ok(guardIndex >= 0 && fixtureBranchIndex > guardIndex);
  assert.ok(liveFetchIndex > fixtureBranchIndex);

  const fixtureBranch = discovery.slice(fixtureBranchIndex, liveFetchIndex);
  assert.match(fixtureBranch, /import\("\.\/discoverVisualTestFixtures"\)/);
  assert.match(fixtureBranch, /setCreators\(DISCOVER_VISUAL_TEST_FIXTURES\)/);
  assert.match(fixtureBranch, /return;/);
  assert.doesNotMatch(fixtureBranch, /fetch\(/);

  const card = discovery.slice(
    discovery.indexOf("function CreatorDiscoveryCard"),
    discovery.indexOf("export default function CreatorDiscovery"),
  );
  assert.match(card, /creator\.testOnly\s*\?\s*\(/);
  assert.match(card, /<div className=\{`\$\{styles\.discoveryCard\} \$\{styles\.discoveryTestCard\}`\}>/);
  assert.match(card, /<Link className=\{styles\.discoveryCard\} href=\{`\/c\/\$\{creator\.slug\}`\}>/);
  assert.match(card, /data-test-only=\{creator\.testOnly \? "true" : undefined\}/);
  assert.match(card, /--discover-test-aspect-ratio":\s*creator\.visualAspectRatio/);
  assert.match(discovery, /Development-only Creator visual fixtures/);
  assert.doesNotMatch(card, /TEST ONLY|Visual fixture · not interactive/);
});