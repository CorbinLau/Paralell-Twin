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

test("mobile polish brings photographs forward without clipping Creator identity or shrinking the card tap target", () => {
  const styles = source("components/creator-platform/platform.module.css");
  const mobile = styles.slice(
    styles.indexOf("@media (max-width: 680px)"),
    styles.indexOf("@media (max-width: 760px)"),
  );
  const discovery = source("components/creator-platform/CreatorDiscovery.tsx");

  assert.match(mobile, /\.discoverPage \.discoverHero\s*\{[^}]*padding:\s*12px 20px 10px;/);
  assert.match(mobile, /\.discoverPage :global\(\.navActions > \.navDiscoverCurrent\)\s*\{[^}]*position:\s*relative;/);
  assert.match(mobile, /\.discoverPage \.heading h1\s*\{[^}]*margin:\s*1px 0 4px;/);
  assert.match(mobile, /\.discoverPage \.discoveryCard\s*\{[^}]*border-radius:\s*15px;[^}]*box-shadow:\s*none;/);
  assert.match(mobile, /\.discoveryCopy\s*\{[^}]*padding:\s*10px 11px 12px;/);
  assert.match(mobile, /\.discoveryCopy p\s*\{[^}]*font-size:\s*13px;[^}]*line-height:\s*1\.38;/);
  assert.match(mobile, /\.discoveryPresence\s*\{[^}]*font-size:\s*11px;[^}]*line-height:\s*1\.3;/);
  assert.match(mobile, /\.discoveryOpen\s*\{[^}]*width:\s*fit-content;[^}]*max-width:\s*100%;[^}]*font-size:\s*11px;[^}]*font-weight:\s*500;/);
  assert.match(mobile, /\.discoveryImageLabel\s*\{[^}]*padding:\s*3px 6px;[^}]*font-size:\s*8px;[^}]*opacity:\s*\.82;/);
  assert.match(mobile, /@media \(max-width: 380px\)[\s\S]*\.discoveryCopy\s*\{[^}]*padding:\s*9px 9px 10px;/);
  assert.doesNotMatch(mobile, /line-clamp|text-overflow|max-height|white-space:\s*nowrap/);
  assert.match(discovery, /<Link className=\{styles\.discoveryCard\} href=\{`\/c\/\$\{creator\.slug\}`\}>/);
  assert.match(discovery, /Get to know \{creator\.displayName\}/);
});

test("mobile polish leaves the product footer intact and adds no development-overlay hiding rules", () => {
  const footer = source("components/Footer.tsx");
  const globals = source("app/globals.css");
  const styles = source("components/creator-platform/platform.module.css");

  assert.match(footer, /<footer className="container footer">\{PRODUCT_BRAND\} · v0\.1<\/footer>/);
  assert.match(globals, /\.footer\s*\{[^}]*border-top:\s*1px solid var\(--jume-line\)/);
  assert.doesNotMatch(styles, /nextjs-portal|nextjs-dev|devIndicator|scrollbar-width:\s*none/);
  const mobile = styles.slice(styles.indexOf("@media (max-width: 680px)"));
  assert.doesNotMatch(mobile, /:global\(\.footer\)|footer\s*\{/);
});