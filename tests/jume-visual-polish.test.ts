import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

test("Discover labels synthetic review data only after the explicit development fixture branch", () => {
  const source = read("components/creator-platform/CreatorDiscovery.tsx");
  assert.match(source, /process\.env\.NODE_ENV === "development"\s*&& new URLSearchParams\(window\.location\.search\)\.get\("discover-test-only"\) === "1"/);
  assert.match(source, /creators\.some\(\(creator\) => creator\.testOnly\) && \([\s\S]*?TEST ONLY · Development visual fixtures/);
  assert.match(source, /no real Creator data/);
  assert.match(source, /data-card-count=\{creators\.length\}/);
});

test("desktop Discover caps identity cards, centers incomplete rows, and reserves four columns for wide screens", () => {
  const css = read("components/creator-platform/platform.module.css");
  const desktop = css.slice(css.indexOf("@media (min-width: 900px)"), css.indexOf("@media (min-width: 1440px)"));
  const wide = css.slice(css.indexOf("@media (min-width: 1440px)"), css.indexOf("@media (min-width: 681px)"));
  // Two CSS tracks per card give three / four visible card columns.
  assert.match(desktop, /grid-template-columns:\s*repeat\(6,minmax\(0,1fr\)\)/);
  assert.match(desktop, /grid-column:\s*span 2;\s*max-width:\s*344px/);
  assert.match(desktop, /nth-child\(3n \+ 1\)[^}]*grid-column:\s*3 \/ span 2/);
  assert.match(desktop, /nth-last-child\(2\):nth-child\(3n \+ 1\)[^}]*grid-column:\s*2 \/ span 2/);
  assert.match(wide, /grid-template-columns:\s*repeat\(8,minmax\(0,1fr\)\)/);
  assert.match(wide, /width:\s*min\(1352px, calc\(100% - 80px\)\)/);
  for (const start of [2, 3, 4]) assert.match(wide, new RegExp(`grid-column:\\s*${start} / span 2`));
  assert.match(desktop, /\.discoverPage \.discoveryGrid \.discoveryItem \.discoveryImage\s*\{[^}]*height:\s*auto;[^}]*aspect-ratio:\s*4 \/ 5/);
});

test("mobile retains two-column masonry and varied image proportions", () => {
  const css = read("components/creator-platform/platform.module.css");
  const mobile = css.slice(css.indexOf("@media (max-width: 680px)"));
  assert.match(mobile, /\.discoveryMasonry\s*\{[^}]*grid-template-columns:\s*repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(mobile, /data-variant="0"[^}]*height:\s*250px/);
  assert.match(css, /data-test-only="true"[^}]*aspect-ratio:\s*var\(--discover-test-aspect-ratio/);
  assert.doesNotMatch(css, /nextjs-portal|nextjs-dev|devIndicator/);
});

test("profile editorial polish remains a production-only opt-in with shared Raspberry actions", () => {
  const css = read("components/relationship-economy/MiaProfile.module.css");
  assert.match(css, /\.productionPage \.hero\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1\.04fr\) minmax\(0, \.96fr\)/);
  assert.match(css, /\.productionPage \.hero \+ \.mediaSection\s*\{[^}]*border-top:\s*1px solid var\(--jume-line\)/);
  assert.match(css, /\.productionPage \.primaryButton\s*\{[^}]*background:\s*var\(--jume-accent\)/);
  assert.match(css, /@media \(max-width: 820px\)[^]*\.productionPage \.hero\s*\{[^}]*grid-template-columns:\s*minmax\(0, 1fr\)/);
});