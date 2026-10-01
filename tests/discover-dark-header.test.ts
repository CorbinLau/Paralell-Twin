import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function source(path: string) {
  return readFileSync(resolve(process.cwd(), path), "utf8");
}

test("Discover Full Dark is scoped to the public page and keeps navigation legible", () => {
  const frame = source("components/creator-platform/PlatformFrame.tsx");
  const styles = source("components/creator-platform/platform.module.css");

  assert.match(frame, /const discoverMode = navVariant === "discover"/);
  assert.match(frame, /if \(discoverMode\) \{[\s\S]*<header className=\{styles\.discoverMasthead\}>/);
  assert.match(frame, /<div className=\{styles\.discoverHero\}>[\s\S]*className=\{styles\.heading\}/);
  assert.match(frame, /<main className="container section">[\s\S]*\{children\}/);

  assert.match(styles, /\.discoverPage\s*\{[^}]*min-height:\s*100dvh;[^}]*color:\s*#F5F0E8;[^}]*background:\s*#151316;/);
  assert.match(styles, /\.discoverPage \.discoverMasthead\s*\{[^}]*color:\s*#F5F0E8;[^}]*background:\s*#151316;[^}]*border-radius:\s*0;/);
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

test("mobile Discover keeps compact navigation and a continuous dark title area with Raspberry accents", () => {
  const styles = source("components/creator-platform/platform.module.css");

  assert.match(styles, /\.discoverPage\s*\{[^}]*--discover-accent:\s*#C62F68;/);
  assert.match(styles, /\.discoveryOpen\s*\{[^}]*color:\s*var\(--discover-accent\);/);
  assert.match(styles, /\.discoveryCard:focus-visible\s*\{[^}]*var\(--discover-accent\)/);
  assert.match(styles, /\.discoverPage :global\(\.navDiscoverCurrent::after\)\s*\{[^}]*background:\s*var\(--discover-accent\);/);

  assert.match(
    styles,
    /@media \(max-width: 680px\) \{[\s\S]*?\.discoverPage \.discoverMasthead\s*\{[^}]*background:\s*#151316;[^}]*border-radius:\s*0;/,
  );
  assert.match(
    styles,
    /@media \(max-width: 680px\) \{[\s\S]*?\.discoverPage :global\(\.navDiscover\)\s*\{[^}]*width:\s*100%;[^}]*min-height:\s*0;[^}]*padding:\s*10px[^}]*background:\s*#151316;/,
  );
  assert.match(
    styles,
    /@media \(max-width: 680px\) \{[\s\S]*?\.discoverPage \.discoverHero\s*\{[^}]*width:\s*100%;[^}]*background:\s*#151316;/,
  );
  assert.match(
    styles,
    /@media \(max-width: 680px\) \{[\s\S]*?\.discoverPage \.heading h1\s*\{[^}]*color:\s*#F5F0E8;/,
  );
  assert.match(
    styles,
    /@media \(max-width: 680px\) \{[\s\S]*?\.discoverPage \.heading :global\(\.sectionIntro\)\s*\{[^}]*color:\s*rgba\(245,240,232,\.72\);/,
  );
});

test("Full Dark cards and auxiliary states stay readable without light surface islands", () => {
  const styles = source("components/creator-platform/platform.module.css");

  assert.match(styles, /\.discoveryCard\s*\{[^}]*border:\s*1px solid #393338;[^}]*background:\s*#1D1A1C;/);
  assert.match(styles, /\.discoveryCopy h2\s*\{[^}]*color:\s*#F5F0E8;/);
  assert.match(styles, /\.discoveryCopy p\s*\{[^}]*color:\s*#B7ACAE;[^}]*font-family:\s*Georgia,serif;/);
  assert.match(styles, /\.discoveryPresence\s*\{[^}]*color:\s*#A99EA1;/);
  assert.match(styles, /\.discoverPage \.panel\s*\{[^}]*color:\s*#F5F0E8;[^}]*background:\s*#1D1A1C;/);
  assert.match(styles, /\.discoverPage \.empty\s*\{[^}]*color:\s*#D2C8C8;/);
  assert.match(styles, /\.discoverPage \.error\s*\{[^}]*background:\s*#2A2023;/);
  assert.match(styles, /\.discoverPage :global\(\.footer\)\s*\{[^}]*border-top-color:\s*#393338;[^}]*color:\s*#A99EA1;/);
  assert.doesNotMatch(styles, /nextjs-portal|nextjs-dev|devIndicator|scrollbar-width:\s*none/);
});

test("Full Dark remains Creator identity discovery with unchanged copy and no concept-only controls", () => {
  const page = source("app/discover/page.tsx");
  const discovery = source("components/creator-platform/CreatorDiscovery.tsx");
  const nav = source("components/Nav.tsx");

  assert.match(page, /title="Meet the Creators"/);
  assert.match(page, /description="Meet the person behind each profile, then start a conversation with someone you want to know better\."/);
  assert.match(discovery, /<img src=\{creator\.heroMediaReference\} alt="" \/>/);
  assert.match(discovery, /href=\{`\/c\/\$\{creator\.slug\}`\}/);
  assert.match(discovery, /Get to know \{creator\.displayName\}/);
  assert.match(nav, /discoverMode \? "For Creators" : "Founding creators"/);
  assert.doesNotMatch(page + discovery, /<input|<select|role="tab|type="search"|Search Creators|Filters|followers|followerCount|likeCount|privateCount|price|Live/);
});