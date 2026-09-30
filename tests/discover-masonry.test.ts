import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { distributeCreatorCards } from "../lib/creatorDiscoveryMasonry";

function source(path: string) {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

test("Discover renders a finite list of people linking to their existing Creator profiles", () => {
  const discovery = source("components/creator-platform/CreatorDiscovery.tsx");

  assert.match(discovery, /role="list" aria-label="Creator profiles"/);
  assert.match(discovery, /role="listitem"/);
  assert.match(discovery, /distributeCreatorCards\(creators, columnCount\)/);
  assert.match(discovery, /href=\{`\/c\/\$\{creator\.slug\}`\}/);
  for (const field of ["creator.displayName", "creator.shortLine", "creator.presenceLine"]) {
    assert.ok(discovery.includes(field), `Creator identity context should include ${field}`);
  }
  assert.match(discovery, /Get to know \{creator\.displayName\}/);
  assert.doesNotMatch(discovery, /IntersectionObserver|Load more|infinite scroll|subscriberMedia|privateMedia|mediaCount/);
});

test("Creator cards form a stable column-major waterfall at desktop, tablet, and mobile widths", () => {
  const creators = ["mira", "owen", "avery", "sasha", "jules"];
  const projected = (columnCount: number) =>
    distributeCreatorCards(creators, columnCount).map((column) => column.map((entry) => entry.creator));

  assert.deepEqual(projected(3), [["mira", "sasha"], ["owen", "jules"], ["avery"]]);
  assert.deepEqual(projected(2), [["mira", "avery", "jules"], ["owen", "sasha"]]);
  assert.deepEqual(projected(1), [creators]);
  assert.deepEqual(
    distributeCreatorCards(creators, 3).flat().map((entry) => entry.variant),
    [0, 3, 1, 0, 2],
    "image heights retain a varied pattern across separate columns",
  );
  assert.throws(() => distributeCreatorCards(creators, 0), RangeError);
});

test("Discover masonry uses responsive staggered Creator cards without feed-style motion", () => {
  const styles = source("components/creator-platform/platform.module.css");
  const discovery = source("components/creator-platform/CreatorDiscovery.tsx");

  assert.match(styles, /\.discoveryGrid\s*\{[^}]*grid-template-columns:\s*repeat\(3,minmax\(0,1fr\)\);/);
  assert.match(styles, /\.discoveryColumn\s*\{[^}]*display:\s*grid;[^}]*gap:\s*17px;/);
  assert.match(styles, /\.discoveryItem\[data-variant="0"\] \.discoveryImage\s*\{[^}]*height:\s*310px;/);
  assert.match(styles, /@media \(max-width: 900px\) \{\s*\.discoveryGrid\s*\{[^}]*repeat\(2,minmax\(0,1fr\)\);/);
  assert.match(styles, /\.discoveryGrid\s*\{\s*grid-template-columns:\s*1fr;/);
  assert.match(discovery, /matchMedia\("\(max-width: 420px\)"\)/);
  assert.match(discovery, /matchMedia\("\(max-width: 900px\)"\)/);
  assert.match(styles, /\.discoveryCard:focus-visible/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(discovery, /role="status"/);
  assert.match(discovery, /role="alert"/);
});

test("Discover receives published Creator identity and only public-projected hero media", () => {
  const route = source("app/api/creator-platform/discover/route.ts");
  const mediaPolicy = source("lib/protectedMedia.ts");

  assert.match(route, /isPublishedCreator/);
  assert.match(route, /projectPublicHeroMediaReference\(/);
  assert.match(mediaPolicy, /record && isPublicProtectedMediaHero\(reference, creatorId, record\)/);
});
