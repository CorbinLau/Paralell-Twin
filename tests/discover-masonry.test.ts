import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function source(path: string) {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

test("Discover renders a finite list of people linking to their existing Creator profiles", () => {
  const discovery = source("components/creator-platform/CreatorDiscovery.tsx");

  assert.match(discovery, /<ul className=\{styles\.discoveryGrid\} aria-label="Creator profiles">/);
  assert.match(discovery, /creators\.map\(\(creator\) =>/);
  assert.match(discovery, /href=\{`\/c\/\$\{creator\.slug\}`\}/);
  for (const field of ["creator.displayName", "creator.shortLine", "creator.presenceLine"]) {
    assert.ok(discovery.includes(field), `Creator identity context should include ${field}`);
  }
  assert.match(discovery, /Get to know \{creator\.displayName\}/);
  assert.doesNotMatch(discovery, /IntersectionObserver|Load more|infinite scroll|subscriberMedia|privateMedia|mediaCount/);
});

test("Discover masonry uses responsive staggered Creator cards without feed-style motion", () => {
  const styles = source("components/creator-platform/platform.module.css");
  const discovery = source("components/creator-platform/CreatorDiscovery.tsx");

  assert.match(styles, /\.discoveryGrid\s*\{[^}]*columns:\s*3;/);
  assert.match(styles, /\.discoveryItem\s*\{[^}]*break-inside:\s*avoid;/);
  assert.match(styles, /\.discoveryItem:nth-child\(4n \+ 1\) \.discoveryImage\s*\{[^}]*height:\s*310px;/);
  assert.match(styles, /\.discoveryGrid\s*\{\s*column-count:\s*2;/);
  assert.match(styles, /\.discoveryGrid\s*\{\s*column-count:\s*1;/);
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