import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { jumeAuthAppearance } from "../components/jumeAuthAppearance";

const read = (path: string) => readFileSync(path, "utf8");
const css = read("app/globals.css");
const root = css.match(/:root\s*\{([^}]+)\}/)?.[1] ?? "";
const tokens = Object.fromEntries(
  [...root.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]),
);

function luminance(hex: string) {
  const rgb = hex.replace("#", "").match(/../g)!.map((value) => parseInt(value, 16) / 255);
  const [r, g, b] = rgb.map((value) => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
  return .2126 * r + .7152 * g + .0722 * b;
}

function contrast(a: string, b: string) {
  const pair = [luminance(a), luminance(b)].sort((left, right) => right - left);
  return (pair[0] + .05) / (pair[1] + .05);
}

test("production aliases share the approved JUME palette", () => {
  for (const [name, hex] of Object.entries({
    "--jume-page": "#151316",
    "--jume-surface": "#1D1A1C",
    "--jume-text": "#F5F0E8",
    "--jume-muted": "#B7ACAE",
    "--jume-accent": "#C62F68",
  })) assert.equal(tokens[name]?.toUpperCase(), hex);
  assert.equal(tokens["--bg"], "var(--jume-page)");
  assert.equal(tokens["--text"], "var(--jume-text)");
  assert.equal(tokens["--accent"], "var(--jume-accent)");
  assert.doesNotMatch(css, /fonts\.googleapis\.com/);
});

test("shared text, controls, and button states retain readable contrast", () => {
  for (const background of ["--jume-page", "--jume-surface", "--jume-control"]) {
    for (const foreground of ["--jume-text", "--jume-muted", "--jume-quiet", "--jume-accent-text"]) {
      assert.ok(contrast(tokens[foreground], tokens[background]) >= 4.5, `${foreground} on ${background}`);
    }
  }
  for (const background of ["--jume-accent", "--jume-accent-hover"]) {
    assert.ok(contrast(tokens["--jume-text"], tokens[background]) >= 4.5, `button text on ${background}`);
  }
});

test("Creator and Subscriber chat share defaults without Raspberry message fills", () => {
  for (const [chat, shared] of Object.entries({
    "--chat-page": "--jume-page",
    "--chat-text": "--jume-text",
    "--chat-muted": "--jume-muted",
    "--chat-border": "--jume-line",
  })) assert.equal(tokens[chat], `var(${shared})`);
  assert.match(css, /\.chatShell \.bubble\.me\s*\{[^}]*background:\s*var\(--jume-surface-raised\)/);
  assert.match(css, /\.personaPreviewButton\.selected\s*\{[^}]*border-bottom-color:\s*var\(--jume-accent\)/);
});

test("profile theme is opt-in and Studio uses the same semantic surfaces", () => {
  const profile = read("components/relationship-economy/MiaProfile.module.css");
  assert.match(profile, /\.productionPage\s*\{[^}]*--mulberry:\s*var\(--jume-accent\)/);
  assert.match(read("components/relationship-profile/CanonicalRelationshipProfile.tsx"), /className=\{`\$\{styles\.page\} \$\{styles\.productionPage\}`\}/);
  const studio = read("components/creator-platform/platform.module.css");
  assert.match(studio, /\.panel\s*\{[^}]*background:\s*var\(--jume-surface\)/);
  // The anchor must be defined before responsive rules, not only on mobile.
  const desktop = studio.split("@media")[0];
  assert.match(desktop, /\.discoverPage :global\(\.navActions > \.navDiscoverCurrent\)\s*\{\s*position:\s*relative;/);
  assert.match(read("app/creator/twin/calibrate/page.module.css"), /\.workspace\s*\{[^}]*background:[^;]*var\(--jume-surface\)/);
});

test("frozen references and Presence restore their complete baseline instead of inheriting production colors", () => {
  const legacy = read("app/legacy-theme.css");
  assert.match(css, /^@import "\.\/legacy-theme\.css";/);
  assert.match(read("app/dev/layout.tsx"), /className="devLegacyTheme"/);
  for (const boundary of ["devLegacyTheme", "PresenceControls_page", "MiaDemoChat_page", "MiaProfile_page"]) {
    assert.ok(legacy.includes(boundary), boundary);
  }
  assert.match(legacy, /MiaProfile_page[^]*:not\(:has\(\[class\*="MiaProfile_productionPage"\]\)\)/);
  assert.match(legacy, /@scope/);
  assert.match(legacy, /--bg:\s*var\(--ivory\)/);
  assert.match(legacy, /--chat-page:\s*initial/);
  assert.match(legacy, /input, textarea, select\s*\{[^}]*color:\s*var\(--text\)/);
  assert.match(legacy, /\.chatExperience\s*\{[^}]*--chat-page:\s*#211d20/);
});

test("shared Clerk appearance is presentation-only and retains sign-in controls", () => {
  assert.equal(jumeAuthAppearance.variables.colorPrimary, tokens["--jume-accent"]);
  assert.equal(jumeAuthAppearance.variables.colorForeground, tokens["--jume-text"]);
  assert.equal(jumeAuthAppearance.variables.colorBackground, tokens["--jume-surface"]);
  const layout = read("app/layout.tsx");
  assert.match(layout, /appearance=\{jumeAuthAppearance\}/);
  assert.match(layout, /publishableKey=\{process\.env\.CLERK_PUBLISHABLE_KEY\} signInUrl="\/sign-in"/);
  const signIn = read("app/sign-in/[[...sign-in]]/page.tsx");
  assert.match(signIn, /\.\.\.jumeAuthAppearance/);
  assert.match(signIn, /routing="path"\s+path="\/sign-in"/);
  assert.match(signIn, /footerAction:\s*\{\s*display:\s*"none"\s*\}/);
  assert.match(signIn, /socialButtons:\s*\{\s*display:\s*"none"\s*\}/);
});