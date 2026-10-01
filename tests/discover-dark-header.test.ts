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
  assert.match(styles, /\.discoverPage :global\(\.brand::first-letter\)\s*\{[^}]*color:\s*#C62F68;/);
  assert.match(styles, /\.discoverPage :global\(\.kicker\)\s*\{[^}]*color:\s*#C62F68;/);
  assert.match(styles, /\.discoverPage :global\(\.navDiscoverCurrent\)\s*\{[^}]*color:\s*#F5F0E8;/);
  assert.match(styles, /\.discoverPage :global\(\.navDiscoverCreators\)\s*\{[^}]*rgba\(245,240,232,\.72\);/);
  assert.match(styles, /\.discoverPage :global\(\.navDiscoverAuth\)\s*\{[^}]*color:\s*#F5F0E8;/);
  assert.match(styles, /\.discoverPage \.heading h1\s*\{[^}]*color:\s*#F5F0E8;/);
  assert.match(styles, /\.discoverPage \.heading :global\(\.sectionIntro\)\s*\{[^}]*color:\s*rgba\(245,240,232,\.78\);/);
  assert.match(styles, /\.discoverPage :global\(\.navDiscoverCurrent:focus-visible\)[\s\S]*outline: 3px solid #C62F68/);
});