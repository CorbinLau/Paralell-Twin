"use client";

import { useState, type CSSProperties } from "react";
import Image from "next/image";
import miaCoffee from "@/attached_assets/generated_images/mia-public-coffee.jpg";
import miaWeekend from "@/attached_assets/generated_images/mia-public-weekend.jpg";
import miaPrivate from "@/attached_assets/generated_images/mia-private-bts.jpg";
import manDay from "@/attached_assets/generated_images/jume-d-man-day.jpg";
import manNight from "@/attached_assets/generated_images/jume-d-man-night.jpg";
import styles from "./MagneticIntimacy.module.css";

type Theme = "day" | "night";

function Mark({ className = "" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 40 32" role="img" aria-label="JUME shared bridge mark">
      <path d="M4 25V8c0-2.2 1.8-4 4-4s4 1.8 4 4v10c0 4.4 3.6 8 8 8" />
      <path d="M36 25V8c0-2.2-1.8-4-4-4s-4 1.8-4 4v10c0 4.4-3.6 8-8 8" />
      <path d="M12 18h16" />
    </svg>
  );
}

function Presence({ label = "Here now" }: { label?: string }) {
  return <span className={styles.presence}><i aria-hidden="true" />{label}</span>;
}

function Photo({
  src,
  alt,
  className,
  priority = false,
}: {
  src: typeof miaCoffee;
  alt: string;
  className: string;
  priority?: boolean;
}) {
  return <Image className={className} src={src} alt={alt} priority={priority} sizes="(max-width: 700px) 100vw, 50vw" />;
}

export default function MagneticIntimacy() {
  const [theme, setTheme] = useState<Theme>("day");

  return (
    <section className={styles.lab} data-theme={theme} aria-labelledby="direction-title">
      <div className={styles.topline}>
        <header className={styles.header}>
          <a className={styles.brand} href="#magnetic-intimacy" aria-label="JUME Direction D, back to top">
            <Mark className={styles.mark} />
            <span>JUME</span>
          </a>
          <a className={styles.headerNote} href="#top">Current muted studies <b>/</b> A, B, C</a>
          <span className={styles.devLabel}>Visual study · Development only</span>
        </header>
      </div>

      <div className={styles.page} id="magnetic-intimacy">
        <section className={styles.intro} aria-labelledby="direction-title">
          <div className={styles.introTitle}>
            <p className={styles.kicker}><span>D / 04</span> Magnetic intimacy</p>
            <h1 id="direction-title">A little closer.<br /><em>A little more alive.</em></h1>
          </div>
          <div className={styles.introAside}>
            <p>Warmth belongs to the relationship. Color belongs to the moments that matter.</p>
            <div className={styles.themeSwitch} role="group" aria-label="Choose Direction D appearance">
              <span className={styles.switchLabel}>Material</span>
              <button type="button" aria-pressed={theme === "day"} onClick={() => setTheme("day")}>Day</button>
              <button type="button" aria-pressed={theme === "night"} onClick={() => setTheme("night")}>Night</button>
            </div>
          </div>
        </section>

        <section className={styles.firstSpecimen} aria-label="Creator discovery and profile specimen">
          <div className={styles.specimenMeta}>
            <span>01 / Meet someone</span>
            <span>Creator discovery · visual study</span>
          </div>
          <article className={styles.discovery}>
            <div className={styles.discoveryPhoto}>
              <Photo src={miaCoffee} alt="Mia pauses by a café window with a coffee" className={styles.coverImage} priority />
              <span className={styles.imageIndex}>A face, a feeling, a beginning</span>
            </div>
            <div className={styles.discoveryInfo}>
              <div className={styles.discoveryTop}><span className={styles.available}>A new introduction</span><span>Brooklyn, NY</span></div>
              <h2>Mia <span>34</span></h2>
              <p className={styles.discoveryLine}>“I’m happiest when the day has nowhere urgent to be.”</p>
              <div className={styles.tags}><span>Slow mornings</span><span>Live music</span><span>Good questions</span></div>
              <div className={styles.discoveryBottom}>
                <span>Thoughtfully introduced</span>
                <span className={styles.arrowMark} aria-hidden="true">↗</span>
              </div>
            </div>
          </article>
          <article className={styles.profileHero}>
            <div className={styles.profilePhoto}>
              <Photo src={manDay} alt="A male Creator prototype in soft daylight" className={styles.coverImage} />
              <span className={styles.photoTag}>Creator profile · visual study</span>
            </div>
            <div className={styles.profileCopy}>
              <div className={styles.profileByline}><span>Jules · 36</span><Presence /></div>
              <h2>Here, when{" "}<br /><em>I can be.</em></h2>
              <p>Small, honest moments. A note when the city goes quiet. A place to return without needing a reason.</p>
              <div className={styles.profileFooter}><span>Made at his pace</span><span className={styles.dotDivider}>·</span><span>Private by nature</span></div>
              <span className={styles.studyPill}>Profile preview · visual study</span>
            </div>
          </article>
        </section>

        <section className={styles.section} aria-labelledby="home-title">
          <div className={styles.sectionHeading}>
            <p className={styles.sectionIndex}>02 / A place to return</p>
            <h2 id="home-title">The relationship<br /><em>is the interface.</em></h2>
            <p className={styles.sectionNote}>Quiet structure. Human details held close. The color arrives only where there is something to feel.</p>
          </div>
          <article className={styles.homeWindow}>
            <aside className={styles.homeRail}>
              <div className={styles.miniBrand}><Mark className={styles.miniMark} /><span>JUME</span></div>
              <span className={styles.railEyebrow}>Your space</span>
              <span className={`${styles.railItem} ${styles.railCurrent}`}><i>◌</i> Home</span>
              <span className={styles.railItem}><i>○</i> Moments</span>
              <span className={styles.railItem}><i>⌁</i> Messages</span>
              <span className={styles.railItem}><i>⋯</i> Your settings</span>
              <div className={styles.railNote}><span className={styles.bridgeGlyph}><Mark /></span><strong>Only yours.</strong><small>Your pace. Your boundaries. Always.</small></div>
            </aside>
            <div className={styles.homeContent}>
              <div className={styles.homeHeader}><div><span className={styles.micro}>THURSDAY, 6:18 PM</span><h3>Stay a little closer.</h3></div><span className={styles.homeAvatar}>M</span></div>
              <div className={styles.memoryCard}>
                <Photo src={miaWeekend} alt="Mia looking out across the coast from a train" className={styles.memoryImage} />
                <div className={styles.memoryOverlay}><span className={styles.memoryLabel}>A moment from Mia</span><strong>Somewhere between<br />here and the sea.</strong><span>Shared just for you · 2 hours ago</span></div>
              </div>
              <div className={styles.homeLower}>
                <div className={styles.homeMessage}><span className={styles.messageIcon}>M</span><div><span className={styles.micro}>A NOTE FROM MIA</span><p>I saved you the window seat. It’s the good side of the train.</p></div><span className={styles.unread} aria-label="Unread note" /></div>
                <div className={styles.returnNote}><span className={styles.momentSymbol} aria-hidden="true">J</span><span><strong>There’s more when you’re ready.</strong><small>Nothing here needs an answer right away.</small></span></div>
              </div>
            </div>
          </article>
        </section>

        <section className={styles.section} aria-labelledby="conversation-title">
          <div className={styles.sectionHeading}>
            <p className={styles.sectionIndex}>03 / A conversation, unhurried</p>
            <h2 id="conversation-title">Presence without<br /><em>the performance.</em></h2>
            <p className={styles.sectionNote}>Text, voice, and the small things that make a conversation feel inhabited.</p>
          </div>
          <article className={styles.chatWindow}>
            <header className={styles.chatHeader}>
              <div className={styles.chatAvatar}><Photo src={miaCoffee} alt="Mia, conversation profile" className={styles.coverImage} /></div>
              <div className={styles.chatIdentity}><strong>Mia</strong><Presence label="Around this evening" /></div>
              <span className={styles.chatMeta}>A private conversation</span>
            </header>
            <div className={styles.chatBody}>
              <p className={styles.chatDate}>TODAY · 6:09 PM</p>
              <div className={styles.chatBubble}>I found the little bookstore you told me about. I think I accidentally stayed for two hours.<small>Mia · 6:09 PM</small></div>
              <div className={`${styles.chatBubble} ${styles.chatMine}`}>That sounds like exactly the right amount of accidental.<small>You · 6:13 PM</small></div>
              <div className={styles.voiceNote}>
                <span className={styles.playButton} aria-hidden="true">▶</span>
              <div className={styles.waveform} aria-label="Voice note waveform">{Array.from({ length: 27 }, (_, index) => <i key={index} style={{ "--bar": `${12 + ((index * 17) % 25)}px` } as CSSProperties & { "--bar": string }} />)}</div>
                <span className={styles.voiceTime}>0:18</span>
                <small>A voice note from Mia · 6:15 PM</small>
              </div>
              <figure className={styles.photoMoment}>
                <Photo src={miaPrivate} alt="Mia in a softly lit studio after making music" className={styles.chatPhoto} />
                <figcaption><span>She sent you a little of her evening</span><small>6:17 PM</small></figcaption>
              </figure>
              <div className={styles.composer}><span>Write when you’re ready…</span><span className={styles.composerAction}>↑</span></div>
            </div>
            <footer className={styles.chatFoot}><span><i /> Your space, between two people</span><span>Private by default</span></footer>
          </article>
        </section>

        <section className={styles.section} aria-labelledby="media-title">
          <div className={styles.sectionHeading}>
            <p className={styles.sectionIndex}>04 / More, when it’s yours</p>
            <h2 id="media-title">A little more<br /><em>of me.</em></h2>
            <p className={styles.sectionNote}>The protected moment still feels personal. Two states shown together as an identity mockup.</p>
          </div>
          <div className={styles.mediaStates}>
            <article className={styles.mediaCard}>
              <div className={styles.mediaHead}><span>SUBSCRIBED · VISIBLE</span><span className={styles.accessDot}>●</span></div>
              <div className={styles.mediaVisual}><Photo src={miaPrivate} alt="Mia at home in warm lamplight, subscriber media preview" className={styles.coverImage} /><span className={styles.mediaPlay} aria-hidden="true">▶</span><span className={styles.mediaLength}>00:38</span></div>
              <div className={styles.mediaCaption}><strong>A little behind the scenes</strong><span>Made after the last song · 38 sec</span></div>
            </article>
            <article className={styles.mediaCard}>
              <div className={styles.mediaHead}><span>NOT SUBSCRIBED · TEASER</span><span className={styles.accessMark}>01 / 03</span></div>
              <div className={`${styles.mediaVisual} ${styles.teaserVisual}`}><Photo src={miaPrivate} alt="Tasteful warm-lit glimpse of Mia's studio, protected media teaser" className={styles.coverImage} /><span className={styles.teaserVeil} /><div className={styles.teaserCopy}><span className={styles.teaserLock}>J</span><strong>A moment kept<br />a little closer.</strong><small>For subscribers · 38 sec</small></div></div>
              <div className={styles.mediaCaption}><strong>After the room went quiet</strong><span>A glimpse of the evening, just for you</span></div>
            </article>
          </div>
          <p className={styles.mockupNote}>Static identity study · No access or entitlement behavior</p>
        </section>

        <section className={styles.section} aria-labelledby="treat-title">
          <div className={styles.sectionHeading}>
            <p className={styles.sectionIndex}>05 / A small way to show up</p>
            <h2 id="treat-title">Care can be<br /><em>quite practical.</em></h2>
            <p className={styles.sectionNote}>The invitation feels personal; the recurring nature stays in plain sight.</p>
          </div>
          <article className={styles.treatCard}>
            <div className={styles.treatOrb} aria-hidden="true"><span>J</span><i /><i /><i /></div>
            <div className={styles.treatCopy}>
              <span className={styles.treatKicker}>A CREATOR TREAT · VISUAL STUDY</span>
              <h3>Keep my coffee{" "}<br /><em>habit alive?</em></h3>
              <p>Three coffees would make my month a little better.</p>
              <div className={styles.treatPrice}><strong>$14.99<span>/month</span></strong><small>A recurring monthly treat</small></div>
              <span className={styles.treatCta}>Coffee’s on me <b aria-hidden="true">↗</b></span>
              <small className={styles.renewal}>Renews monthly · Cancel anytime</small>
            </div>
            <aside className={styles.treatAside}><span className={styles.cupStamp}>A little<br />kindness</span><small>Not a transaction screen<br />Identity-only concept</small></aside>
          </article>
        </section>

        <section className={styles.section} aria-labelledby="gift-title">
          <div className={styles.sectionHeading}>
            <p className={styles.sectionIndex}>06 / A one-time gesture</p>
            <h2 id="gift-title">A note with<br /><em>a little glow.</em></h2>
            <p className={styles.sectionNote}>One small celebration. No cart, no pressure, just a thoughtful moment between people.</p>
          </div>
          <article className={styles.giftCard}>
            <div className={styles.giftGlow} aria-hidden="true"><span>J</span><i /><i /><i /></div>
            <div className={styles.giftContent}>
              <span className={styles.giftEyebrow}>A ONE-TIME GIFT · VISUAL STUDY</span>
              <h3>For the songs<br />you sent me.</h3>
              <p>“That last one stayed with me all day.”</p>
              <div className={styles.giftBottom}><span className={styles.giftCta}>Send a little something <b aria-hidden="true">↗</b></span><span>Just once · With a note</span></div>
            </div>
            <Photo src={manNight} alt="A male Creator prototype in intimate evening light" className={styles.giftPhoto} />
          </article>
        </section>

        <section className={styles.section} aria-labelledby="studio-title">
          <div className={styles.sectionHeading}>
            <p className={styles.sectionIndex}>07 / The other side of JUME</p>
            <h2 id="studio-title">A studio that<br /><em>lets you work.</em></h2>
            <p className={styles.sectionNote}>Same visual DNA, quieter hands. Creator tools stay clear, composed, and useful.</p>
          </div>
          <article className={styles.studio}>
            <aside className={styles.studioSidebar}>
              <div className={styles.studioBrand}><Mark className={styles.miniMark} /><span>JUME</span><small>CREATOR STUDIO</small></div>
              <span className={styles.studioNavActive}>Overview</span><span>Messages</span><span>Moments</span><span>Audience</span><span>Settings</span>
              <div className={styles.studioUser}><span className={styles.studioInitial}>M</span><span><strong>Mia Rivera</strong><small>Creator account</small></span><span className={styles.studioDots}>···</span></div>
            </aside>
            <div className={styles.studioMain}>
              <div className={styles.studioTop}><div><span className={styles.micro}>THURSDAY, MAY 16</span><h3>Good evening, Mia.</h3><p>Your space is steady. Here’s what’s happening.</p></div><span className={styles.studioPeriod}>Last 7 days⌄</span></div>
              <div className={styles.studioStats}><div><span>Active subscribers</span><strong>1,284</strong><small className={styles.statUp}>↑ 8.4% <em>vs. last week</em></small></div><div><span>New messages</span><strong>38</strong><small>12 still unread</small></div><div><span>Creator earnings</span><strong>$2,481</strong><small>Updated just now</small></div></div>
              <div className={styles.studioActivity}>
                <div className={styles.activityHead}><strong>Recent activity</strong><span>View all</span></div>
                <div className={styles.activityRow}><span className={styles.activityAvatar}>J</span><span><strong>Jordan sent a note</strong><small>“That song you shared…” · 4 min ago</small></span><i /></div>
                <div className={styles.activityRow}><span className={styles.activityAvatar}>A</span><span><strong>Alex joined your space</strong><small>New subscriber · 26 min ago</small></span><i /></div>
              </div>
              <div className={styles.studioFooter}><span>All systems feel good</span><span>Private by default</span></div>
            </div>
          </article>
        </section>

        <section className={styles.section} aria-labelledby="after-dark-title">
          <div className={styles.sectionHeading}>
            <p className={styles.sectionIndex}>08 / A related identity thought</p>
            <h2 id="after-dark-title">Same pulse.<br /><em>Later hours.</em></h2>
            <p className={styles.sectionNote}>Identity-only concept. Not a link, destination, discovery surface, or product behavior.</p>
          </div>
          <div className={styles.afterDark}>
            <div className={styles.dayBrandPlate}><div className={styles.plateBrand}><Mark className={styles.plateMark} /><strong>JUME</strong></div><span>DAY / CLOSENESS IN THE OPEN</span><div className={styles.plateRule} /><p>Human warmth.<br />Room to arrive.</p><small>Bone · rose · mulberry</small></div>
            <div className={styles.darkBrandPlate}><div className={styles.plateBrand}><Mark className={styles.plateMark} /><strong>JUME <i>After Dark</i></strong></div><span>IDENTITY-ONLY CONCEPT</span><div className={styles.nightDisc} /><div className={styles.plateRule} /><p>Deeper warmth.<br />A more private hour.</p><small>Graphite · ember · orchid</small></div>
          </div>
        </section>

        <section className={styles.comparison} aria-labelledby="comparison-title">
          <div className={styles.comparisonIntro}><span className={styles.sectionIndex}>09 / Notes, not verdicts</span><h2 id="comparison-title">Two readings<br /><em>of the same promise.</em></h2><p>A compact visual comparison. Neither direction is declared the winner.</p></div>
          <div className={styles.compareTable}>
            <div className={styles.compareHeader}><span>Observation</span><strong>Current muted direction</strong><strong>D — Magnetic Intimacy</strong></div>
            {[
              ["Emotional energy", "Quiet and contained", "Selectively intensified"],
              ["Gender neutrality", "Soft, broadly neutral", "More expressive; imagery carries weight"],
              ["Premium perception", "Understated and familiar", "Editorial with higher contrast"],
              ["Human attraction", "Gentle, low-pressure", "Portrait-led and more immediate"],
              ["CTA prominence", "Discreet, low contrast", "Emphasis at decision points"],
              ["Relationship warmth", "Even across the interface", "Concentrated around shared moments"],
              ["Creator imagery", "Supporting detail", "Primary emotional focus"],
              ["Dark-mode character", "Muted and softened", "Ink with selective violet and warmth"],
            ].map(([label, current, direction]) => (
              <div className={styles.compareRow} key={label}><strong>{label}</strong><span>{current}</span><span>{direction}</span></div>
            ))}
          </div>
        </section>

        <footer className={styles.footer}>
          <span><Mark className={styles.footerMark} /><strong>JUME</strong> / Direction D</span>
          <span>Magnetic Intimacy · Local visual study only</span>
        </footer>
      </div>
    </section>
  );
}