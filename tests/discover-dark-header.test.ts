import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function source(path: string) {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

test("Discover Dark Header is scoped to the public masthead and keeps navigation legible", () => {
  const frame = source("components/creator-platform/PlatformFrame.tsx");
  const styles = source("components/creator-platform/platform.module.css");

  assert.match(frame, /const discoverMode = navVariant === "discover"/);
  assert.match(frame, /if \(discoverMode\) \{[\s\S]*<header className=\{styles\.discoverMasthead\}>/);
  assert.match(frame, /<div className=\{styles\.discoverHero\}>[\s\S]*className=\{styles\.heading\}/);
  assert.match(frame, /<main className="container section">[\s\S]*\{children\}/);

  assert.match(styles, /\.discoverPage \.discoverMasthead\s*\{[^}]*color:\s*#F5F0E8;[^}]*background:\s*#151316;/);
  assert.match(styles, /\.discoverPage :global\(\.brand\)\s*\{[^}]*color:\s*#F5F0E8;/);
  assert.match(styles, /\.discoverPage :global\(\.brand::first-letter\)\s*\{[^}]*color:\s*#F5F0E8;/);
  assert.match(styles, /\.discoverPage :global\(\.kicker\)\s*\{[^}]*color:\s*var\(--discover-accent\);/);
  assert.match(styles, /\.discoverPage :global\(\.navDiscoverCurrent\)\s*\{[^}]*color:\s*#F5F0E8;/);
  assert.match(styles, /\.discoverPage :global\(\.navDiscoverCreators\)\s*\{[^}]*rgba\(245,240,232,\.72\);/);
  assert.match(styles, /\.discoverPage :global\(\.navDiscoverAuth\)\s*\{[^}]*color:\s*#F5F0E8;/);
  assert.match(styles, /\.discoverPage \.heading h1\s*\{[^}]*color:\s*#F5F0E8;/);
  assert.match(styles, /\.discoverPage \.heading :global\(\.sectionIntro\)\s*\{[^}]*color:\s*rgba\(245,240,232,\.78\);/);
  assert.match(styles, /\.discoverPage :global\(\.navDiscoverCurrent:focus-visible\)[\s\S]*outline: 3px solid var\(--discover-accent\)/);
});

test("mobile Discover keeps only navigation on the dark header and uses Raspberry accents", () => {
  const styles = source("components/creator-platform/platform.module.css");

  assert.match(styles, /\.discoverPage\s*\{\s*--discover-accent:\s*#C62F68;\s*\}/);
  assert.match(styles, /\.discoveryOpen\s*\{[^}]*color:\s*var\(--discover-accent\);/);
  assert.match(styles, /\.discoveryCard:focus-visible\s*\{[^}]*var\(--discover-accent\)/);
  assert.match(styles, /\.discoverPage :global\(\.navDiscoverCurrent::after\)\s*\{[^}]*background:\s*var\(--discover-accent\);/);

  assert.match(
    styles,
    /@media \(max-width: 680px\) \{[\s\S]*?\.discoverPage \.discoverMasthead\s*\{[^}]*background:\s*transparent;[^}]*border-radius:\s*0;/,
  );
  assert.match(
    styles,
    /@media \(max-width: 680px\) \{[\s\S]*?\.discoverPage :global\(\.navDiscover\)\s*\{[^}]*width:\s*100%;[^}]*min-height:\s*100px;[^}]*background:\s*#151316;/,
  );
  assert.match(
    styles,
    /@media \(max-width: 680px\) \{[\s\S]*?\.discoverPage \.discoverHero\s*\{[^}]*width:\s*100%;[^}]*background:\s*#F5F0E8;/,
  );
  assert.match(
    styles,
    /@media \(max-width: 680px\) \{[\s\S]*?\.discoverPage \.heading h1\s*\{[^}]*color:\s*#282326;/,
  );
  assert.match(
    styles,
    /@media \(max-width: 680px\) \{[\s\S]*?\.discoverPage \.heading :global\(\.sectionIntro\)\s*\{[^}]*color:\s*var\(--muted\);/,
  );
});