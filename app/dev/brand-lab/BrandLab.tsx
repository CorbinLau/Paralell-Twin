"use client";

import { useState, type CSSProperties, type KeyboardEvent } from "react";
import styles from "./BrandLab.module.css";
import MagneticIntimacy from "./MagneticIntimacy";
import RelationshipTemperature from "./RelationshipTemperature";
import MessengerLab from "./messenger-lab/MessengerLab";
import ConversationDesignSystem from "./conversation-design-system/ConversationDesignSystem";

type PaletteName = "lilac" | "slate" | "mauve";
type SpecimenName = "connection" | "profile" | "messages";

const palettes: { id: PaletteName; name: string; dot: string }[] = [
  { id: "lilac", name: "Quiet lilac", dot: "#898394" },
  { id: "slate", name: "Soft slate", dot: "#7d8989" },
  { id: "mauve", name: "Smoked mauve", dot: "#918495" },
];

const paletteSwatches: Record<PaletteName, { label: string; hex: string }[]> = {
  lilac: [
    { label: "Ground", hex: "#ddd9d2" },
    { label: "Mist", hex: "#cac5d0" },
    { label: "Mauve", hex: "#898394" },
    { label: "Ink", hex: "#504d54" },
    { label: "Night", hex: "#333237" },
  ],
  slate: [
    { label: "Ground", hex: "#d8dbd8" },
    { label: "Mist", hex: "#c2cbc8" },
    { label: "Slate", hex: "#7d8989" },
    { label: "Ink", hex: "#4b5353" },
    { label: "Night", hex: "#303637" },
  ],
  mauve: [
    { label: "Ground", hex: "#ded9dd" },
    { label: "Mist", hex: "#cbc4ce" },
    { label: "Mauve", hex: "#918495" },
    { label: "Ink", hex: "#514b55" },
    { label: "Night", hex: "#343036" },
  ],
};

const paletteLanguage: Record<PaletteName, { title: string; text: string; code: string }> = {
  lilac: {
    title: "Quiet lilac",
    text: "The original Morandi instinct, given more depth. A mineral lavender-gray sits between chalk and graphite—present without leaning sweet.",
    code: "J / 01",
  },
  slate: {
    title: "Soft slate",
    text: "The coolest, most neutral reading. Slate brings the product closer to modern editorial tools while keeping the soft hand of the original palette.",
    code: "J / 02",
  },
  mauve: {
    title: "Smoked mauve",
    text: "A little more human warmth, with the saturation held low. The lavender note stays in the architecture rather than taking over the room.",
    code: "J / 03",
  },
};

const specimens: { id: SpecimenName; label: string }[] = [
  { id: "connection", label: "A new connection" },
  { id: "profile", label: "Personal profile" },
  { id: "messages", label: "Private messages" },
];

export default function BrandLab() {
  const [palette, setPalette] = useState<PaletteName>("lilac");
  const [contrast, setContrast] = useState<"soft" | "clear">("soft");
  const [specimen, setSpecimen] = useState<SpecimenName>("connection");
  const [saved, setSaved] = useState(false);

  function handleSpecimenKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const tabs = Array.from(
      event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [],
    );
    const currentIndex = tabs.indexOf(event.currentTarget);
    const nextIndex = event.key === "Home"
      ? 0
      : event.key === "End"
        ? tabs.length - 1
        : (currentIndex + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
    const nextTab = tabs[nextIndex];
    nextTab?.focus();
    const nextSpecimen = nextTab?.id.replace("tab-", "") as SpecimenName | undefined;
    if (nextSpecimen) setSpecimen(nextSpecimen);
  }

  return (
    <main className={styles.lab} data-theme={palette} data-contrast={contrast}>
      <MagneticIntimacy />
      <RelationshipTemperature />
      <MessengerLab />
      <ConversationDesignSystem />
      <header className={styles.masthead}>
        <a className={styles.wordmark} href="#top" aria-label="JUME brand lab, back to top">
          <span className={styles.mark} aria-hidden="true">j</span>
          JUME
        </a>
        <div className={styles.mastMeta}>
          <span>Identity studies · v0.1</span>
          <span className={styles.devStamp}>Development only</span>
        </div>
      </header>

      <div className={styles.page} id="top">
        <section className={styles.hero} aria-labelledby="page-title">
          <div>
            <span className={styles.eyebrow}>A visual identity in progress / 01—03</span>
            <h1 id="page-title">Closer, with<br /><span>room to be.</span></h1>
          </div>
          <div className={styles.heroAside}>
            <p>JUME is a private place for connection to grow. The identity should feel composed, warm, and quietly assured—never performative.</p>
            <small>Human at the center. Technology in the margins.</small>
          </div>
        </section>

        <div className={styles.controlRail} aria-label="Visual identity controls">
          <div className={styles.controlGroup}>
            <span className={styles.controlLabel}>Color study</span>
            <div className={styles.themeControls} role="group" aria-label="Choose a color study">
              {palettes.map((item) => (
                <button
                  className={styles.themeButton}
                  key={item.id}
                  type="button"
                  aria-pressed={palette === item.id}
                  onClick={() => setPalette(item.id)}
                  style={{ "--swatch": item.dot } as CSSProperties & { "--swatch": string }}
                >
                  <i aria-hidden="true" />{item.name}
                </button>
              ))}
            </div>
          </div>
          <div className={styles.controlGroup}>
            <span className={styles.controlLabel}>Legibility</span>
            <div className={styles.contrastControls} role="group" aria-label="Set contrast">
              <button className={styles.contrastButton} type="button" aria-pressed={contrast === "soft"} onClick={() => setContrast("soft")}>Soft</button>
              <button className={styles.contrastButton} type="button" aria-pressed={contrast === "clear"} onClick={() => setContrast("clear")}>Clear</button>
            </div>
          </div>
        </div>

        <section className={styles.section} id="color" aria-labelledby="color-title">
          <div className={styles.sectionHeading}>
            <span className={styles.sectionIndex}>01 / Color</span>
            <h2 id="color-title">A quieter kind of<br />confidence.</h2>
            <p>Morandi lavender stays in the DNA. The surrounding tones do the grounding.</p>
          </div>
          <div className={styles.paletteStage}>
            <div className={styles.paletteAnchor}>
              <div className={styles.anchorTop}><span>Jume / tonal system</span><span>{paletteLanguage[palette].code}</span></div>
              <div className={styles.anchorTitle}>
                <strong>Softness<br />with a spine.</strong>
                <span>Low chroma · balanced warmth · deliberate contrast</span>
              </div>
            </div>
            <div className={styles.paletteNotes}>
              <div>
                <h3>{paletteLanguage[palette].title}</h3>
                <p>{paletteLanguage[palette].text}</p>
              </div>
              <div className={styles.swatches} aria-label={`${paletteLanguage[palette].title} color palette`}>
                {paletteSwatches[palette].map((swatch) => (
                  <div className={styles.swatch} key={swatch.label}>
                    <span className={styles.swatchColor} style={{ "--swatch": swatch.hex } as CSSProperties & { "--swatch": string }} />
                    <span className={styles.swatchMeta}><strong>{swatch.label}</strong>{swatch.hex}</span>
                  </div>
                ))}
              </div>
              <div className={styles.principleLine}><span>Never the loudest thing in the room.</span><strong>Private by nature.</strong></div>
            </div>
          </div>
        </section>

        <section className={styles.section} id="type" aria-labelledby="type-title">
          <div className={styles.sectionHeading}>
            <span className={styles.sectionIndex}>02 / Voice</span>
            <h2 id="type-title">An invitation,<br />not a pitch.</h2>
            <p>Typography has the same balance as the product: human warmth, held in a clear frame.</p>
          </div>
          <div className={styles.typeGrid}>
            <div className={styles.typeDisplay}>
              <span>Display / Instrument Serif</span>
              <p>Take your time.<br /><em>There’s no rush here.</em></p>
              <span className={styles.typeSampleMeta}>Editorial · expressive · composed</span>
            </div>
            <div className={styles.typeDetail}>
              <div>
                <h3>Clear, never clinical</h3>
                <p>Softly editorial headlines create a human point of view. A neutral, open sans keeps the interface direct, contemporary, and easy to return to.</p>
              </div>
              <small>DM Sans / interface &amp; utility<br />Instrument Serif / moments of feeling</small>
            </div>
          </div>
        </section>

        <section className={styles.section} id="product" aria-labelledby="product-title">
          <div className={styles.sectionHeading}>
            <span className={styles.sectionIndex}>03 / In use</span>
            <h2 id="product-title">It has to feel<br />like a real place.</h2>
            <p>Three small windows into the product. No spectacle; just enough detail to feel considered.</p>
          </div>

          <div className={styles.specimenHeader}>
            <p>Product specimen <strong>— the identity, in someone’s hands</strong></p>
            <div className={styles.tabList} role="tablist" aria-label="Product identity specimens">
              {specimens.map((item) => (
                <button
                  key={item.id}
                  id={`tab-${item.id}`}
                  className={styles.tab}
                  type="button"
                  role="tab"
                  aria-selected={specimen === item.id}
                  aria-controls="specimen-panel"
                  tabIndex={specimen === item.id ? 0 : -1}
                  onClick={() => setSpecimen(item.id)}
                  onKeyDown={handleSpecimenKeyDown}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className={styles.productFrame} id="specimen-panel" role="tabpanel" aria-labelledby={`tab-${specimen}`}>
            <aside className={styles.productRail} aria-label="Product navigation preview">
              <div className={styles.miniBrand}><span className={styles.mark} aria-hidden="true">j</span>JUME</div>
              <span className={styles.railCaption}>Your space</span>
              <span className={`${styles.railLink} ${specimen === "connection" ? styles.railLinkActive : ""}`}><span className={styles.railGlyph} aria-hidden="true">+</span> Discover</span>
              <span className={`${styles.railLink} ${specimen === "profile" ? styles.railLinkActive : ""}`}><span className={styles.railGlyph} aria-hidden="true">i</span> Your profile</span>
              <span className={`${styles.railLink} ${specimen === "messages" ? styles.railLinkActive : ""}`}><span className={styles.railGlyph} aria-hidden="true">···</span> Messages</span>
              <div className={styles.railPrivacy}><strong>Only for you</strong>Your pace, your boundaries. Always yours to change.</div>
            </aside>

            <div className={styles.productContent}>
              <div className={styles.productTopline}>
                <strong>{specimen === "connection" ? "A thoughtful introduction" : specimen === "profile" ? "A little more about you" : "A quieter conversation"}</strong>
                <span>Private by design · You’re in control</span>
              </div>

              {specimen === "connection" && (
                <div className={styles.connectionLayout}>
                  <div className={styles.connectionCopy}>
                    <span className={styles.eyebrow}>Someone worth meeting</span>
                    <h3>Good things begin with a little curiosity.</h3>
                    <p>Mira’s looking for the kind of connection that has room to become something real. Start whenever it feels right.</p>
                    <div className={styles.featureLine}><span className={styles.featureDot} />Introduced with care, not an algorithmic score</div>
                    <div className={styles.profileActions}>
                      <button className={styles.actionButton} type="button" onClick={() => setSpecimen("messages")}>Say hello</button>
                      <button className={styles.saveButton} type="button" aria-pressed={saved} onClick={() => setSaved((value) => !value)}>{saved ? "Saved for later" : "Keep for later"}</button>
                    </div>
                  </div>
                  <div className={styles.profileArtifact} aria-label="Abstract profile monogram for Mira, age 34">
                    <div className={styles.artifactTop}><span>A considered introduction</span><span>01</span></div>
                    <span className={styles.artifactMonogram} aria-hidden="true">M.</span>
                    <div className={styles.artifactBottom}><strong>Mira<small>34 · Brooklyn</small></strong><span>J / M</span></div>
                  </div>
                </div>
              )}

              {specimen === "profile" && (
                <div className={styles.profileDemo}>
                  <span className={styles.eyebrow}>A profile can be a beginning</span>
                  <h3>What feels like you?</h3>
                  <p>Make space for what matters. Share a little, or a lot. The details you choose stay in your hands.</p>
                  <div className={styles.detailChips}><span>Slow Sunday mornings</span><span>Good questions</span><span>Room to grow</span></div>
                  <button className={styles.quietButton} type="button" onClick={() => setSaved((value) => !value)}>{saved ? "Profile preview saved" : "Save this feeling"}</button>
                </div>
              )}

              {specimen === "messages" && (
                <div className={styles.conversation}>
                  <p className={styles.conversationDate}>A moment between two people</p>
                  <div className={styles.message}>I’ve been meaning to try that little bookshop you mentioned.<small>Mira · 8:42 pm</small></div>
                  <div className={`${styles.message} ${styles.messageMine}`}>The one with the reading room? It’s a lovely place to lose an hour.<small>You · 8:46 pm</small></div>
                  <div className={styles.message}>Exactly. I think I’ll go this weekend. No rush to make a plan, though.<small>Mira · 8:49 pm</small></div>
                  <div className={styles.composer}><span>Write something when you’re ready…</span><span aria-hidden="true">↗</span></div>
                </div>
              )}
              <div className={styles.privacyLine}><span className={styles.featureDot} /><span><strong>Private, by default.</strong> Your conversations aren’t a public performance.</span></div>
            </div>
          </div>
        </section>

        <section className={styles.section} id="principles" aria-labelledby="principles-title">
          <div className={styles.sectionHeading}>
            <span className={styles.sectionIndex}>04 / Principles</span>
            <h2 id="principles-title">The feeling is<br />the feature.</h2>
            <p>Small choices keep the identity adult, grounded, and unmistakably personal.</p>
          </div>
          <div className={styles.touchpoints}>
            <article className={styles.touchpoint}>
              <span>01 — Warmth</span>
              <h3>Close, never clingy.</h3>
              <p>Human language without manufactured intimacy. The product makes room; it doesn’t presume.</p>
            </article>
            <article className={styles.touchpoint}>
              <span>02 — Agency</span>
              <h3>Care without pressure.</h3>
              <p>Privacy and personal pace are visible in the details, not buried in a settings page.</p>
            </article>
            <article className={styles.touchpoint}>
              <span>03 — Technology</span>
              <h3>Quietly capable.</h3>
              <p>Let technology support a better introduction. Never let it become the relationship.</p>
            </article>
          </div>
        </section>

        <aside className={styles.quoteBand}>
          <span className={styles.sectionIndex}>The north star</span>
          <blockquote>“A private space where connection can happen at its own pace.”</blockquote>
          <cite>JUME / identity<br />direction 01</cite>
        </aside>

        <footer className={styles.footer}>
          <span><strong>JUME</strong> — a more considered way to meet.</span>
          <span>Identity lab · Local visual exploration</span>
        </footer>
      </div>
    </main>
  );
}