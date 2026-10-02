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

  assert.match(discovery, /role="list" aria-label=\{creatorListLabel\}/);
  assert.match(discovery, /role="listitem"/);
  assert.match(discovery, /distributeCreatorCards\(creators, 2\)/);
  assert.match(discovery, /href=\{`\/c\/\$\{creator\.slug\}`\}/);
  for (const field of ["creator.displayName", "creator.shortLine", "creator.presenceLine"]) {
    assert.ok(discovery.includes(field), `Creator identity context should include ${field}`);
  }
  assert.match(discovery, /Get to know \{creator\.displayName\}/);
  assert.doesNotMatch(discovery, /IntersectionObserver|Load more|infinite scroll|subscriberMedia|privateMedia|mediaCount/);
});

test("mobile Creator masonry distributes cards across two stable columns", () => {
  const creators = ["mira", "owen", "avery", "sasha", "jules"];
  const mobileColumns = distributeCreatorCards(creators, 2);
  const projected = mobileColumns.map((column) => column.map((entry) => entry.creator));

  assert.deepEqual(projected, [["mira", "avery", "jules"], ["owen", "sasha"]]);
  assert.deepEqual(
    mobileColumns.flat().map((entry) => entry.variant),
    [0, 2, 0, 1, 3],
    "mobile image heights retain a varied pattern across both columns",
  );
  assert.throws(() => distributeCreatorCards(creators, 0), RangeError);
});

test("Discover uses orderly desktop grids and reserved mobile masonry", () => {
  const styles = source("components/creator-platform/platform.module.css");
  const discovery = source("components/creator-platform/CreatorDiscovery.tsx");

  assert.match(styles, /\.discoveryGrid\s*\{[^}]*grid-template-columns:\s*repeat\(3,minmax\(0,1fr\)\);/);
  assert.match(styles, /\.discoveryGrid\s*\{[^}]*align-items:\s*stretch;/);
  // Two half-tracks per identity card preserve three/four visible columns
  // while allowing incomplete rows to be centered without stretched cards.
  assert.match(styles, /@media \(min-width: 900px\) \{[\s\S]*?\.discoveryGrid\s*\{[^}]*repeat\(6,minmax\(0,1fr\)\);/);
  assert.match(styles, /@media \(min-width: 1440px\) \{[\s\S]*?\.discoveryGrid\s*\{[^}]*repeat\(8,minmax\(0,1fr\)\);/);
  assert.match(styles, /@media \(min-width: 681px\) and \(max-width: 899px\) \{\s*\.discoveryGrid\s*\{[^}]*repeat\(2,minmax\(0,1fr\)\);/);
  assert.match(styles, /\.discoveryItem\s*\{[^}]*max-width:\s*360px;[^}]*justify-self:\s*center;/);
  assert.match(styles, /\.discoveryGrid > \.discoveryItem\s*\{[^}]*grid-column:\s*span 2;[^}]*max-width:\s*344px;/);
  assert.match(styles, /\.discoveryGrid > \.discoveryItem:last-child:nth-child\(3n \+ 1\)\s*\{[^}]*grid-column:\s*3 \/ span 2;/);
  assert.match(styles, /\.discoveryGrid > \.discoveryItem:nth-last-child\(2\):nth-child\(3n \+ 1\)\s*\{[^}]*grid-column:\s*2 \/ span 2;/);
  assert.match(styles, /\.discoveryGrid > \.discoveryItem:nth-last-child\(3\):nth-child\(4n \+ 1\)\s*\{[^}]*grid-column:\s*2 \/ span 2;/);
  assert.match(styles, /\.discoverPage \.heading\s*\{[^}]*margin-bottom:\s*12px;/);
  assert.match(styles, /@media \(max-width: 680px\) \{[\s\S]*\.discoveryMasonry\s*\{[^}]*repeat\(2,minmax\(0,1fr\)\);/);
  assert.match(styles, /@media \(max-width: 680px\) \{[\s\S]*\.discoverPage \.heading \{ display: block; gap: 0; margin-bottom: 6px; \}/);
  assert.match(styles, /@media \(max-width: 680px\) \{[\s\S]*\.discoverPage :global\(\.navDiscover\) \{[\s\S]*min-height: 0;[\s\S]*background: #151316;/);
  assert.match(styles, /@media \(max-width: 680px\) \{[\s\S]*\.discoverPage \.discoverHero \{[\s\S]*width: 100%;[\s\S]*background: #151316;/);
  assert.match(styles, /@media \(max-width: 680px\) \{[\s\S]*\.discoverPage \.heading :global\(\.sectionIntro\) \{[\s\S]*font-size: 14px;[\s\S]*line-height: 1.36;/);
  assert.match(styles, /\.discoveryItem\[data-variant="0"\] \.discoveryImage\s*\{[^}]*height:\s*250px;/);
  assert.match(discovery, /matchMedia\("\(max-width: 680px\)"\)/);
  assert.match(discovery, /distributeCreatorCards\(creators, 2\)/);
  assert.match(discovery, /data-card-count=\{creators\.length\}/);
  assert.match(discovery, /creators\.map\(\(creator\) =>/);
  assert.ok(
    discovery.indexOf('<div className={styles.discoveryImage}>') <
      discovery.indexOf('<div className={styles.discoveryCopy}>'),
    "Creator photography should lead each profile card",
  );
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
