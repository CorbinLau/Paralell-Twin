import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { DISCOVER_VISUAL_TEST_FIXTURES } from "../components/creator-platform/discoverVisualTestFixtures";

function source(path: string) {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

test("Discover visual fixtures are eight isolated, non-interactive TEST ONLY cards", () => {
  assert.equal(DISCOVER_VISUAL_TEST_FIXTURES.length, 8);
  assert.equal(
    new Set(DISCOVER_VISUAL_TEST_FIXTURES.map((fixture) => fixture.displayName)).size,
    8,
  );

  for (const fixture of DISCOVER_VISUAL_TEST_FIXTURES) {
    assert.equal(fixture.testOnly, true);
    assert.match(fixture.displayName, /^Visual Test \d{2}$/);
    assert.match(fixture.shortLine, /TEST ONLY/);
    assert.match(fixture.presenceLine, /Development visual fixture/);
    assert.match(fixture.visualTone, /^#[0-9a-f]{6}$/i);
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
  assert.match(card, /Visual fixture · not interactive/);
  assert.match(card, /TEST ONLY/);
});