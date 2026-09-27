"use client";

import { useState } from "react";
import Image from "next/image";
import miaCoffee from "@/attached_assets/generated_images/mia-public-coffee.jpg";
import miaEveryday from "@/attached_assets/generated_images/mia-private-everyday.jpg";
import miaHero from "@/attached_assets/generated_images/mia-hero.jpg";
import miaMirror from "@/attached_assets/generated_images/mia-private-mirror.jpg";
import miaAfterHours from "@/attached_assets/generated_images/mia-private-bts.jpg";
import styles from "./RelationshipTemperature.module.css";

type MediaState = "teaser" | "subscriber";

const temperatureStages = ["Ambient", "Warm", "Human", "Magnetic", "Treat", "Night"];

function Mark() {
  return (
    <svg className={styles.mark} viewBox="0 0 40 32" aria-hidden="true">
      <path d="M4 25V8c0-2.2 1.8-4 4-4s4 1.8 4 4v10c0 4.4 3.6 8 8 8" />
      <path d="M36 25V8c0-2.2-1.8-4-4-4s-4 1.8-4 4v10c0 4.4-3.6 8-8 8" />
      <path d="M12 18h16" />
    </svg>
  );
}

function ChapterHead({
  index,
  title,
  temperature,
}: {
  index: string;
  title: string;
  temperature: string;
}) {
  return (
    <div className={styles.chapterHead}>
      <p className={styles.chapterNo}>{index} / {title}</p>
      <p className={styles.stageMeta}>{temperature}</p>
    </div>
  );
}

export default function RelationshipTemperature() {
  const [mediaState, setMediaState] = useState<MediaState>("teaser");
  const isSubscriber = mediaState === "subscriber";

  return (
    <section className={styles.study} aria-labelledby="d2-temperature-title">
      <header className={styles.masthead}>
        <div className={styles.wordmark} aria-label="JUME">
          <Mark />
          <span>JUME</span>
        </div>
        <div className={styles.meta}>
          <span>Identity studies · D2</span>
          <span className={styles.devTag}>Development only</span>
        </div>
      </header>

      <div className={styles.page}>
        <header className={styles.intro}>
          <div>
            <p className={styles.eyebrow}><span>D2 / 05</span> Relationship temperature</p>
            <h1 id="d2-temperature-title">A little closer.<br /><em>A little more alive.</em></h1>
          </div>
          <div className={styles.introAside}>
            <p>One relationship, six temperatures. The interface holds its shape; the warmth arrives only when there is something to feel.</p>
          </div>
        </header>

        <aside className={styles.temperature} aria-label="Lab-only relationship temperature progression">
          <div className={styles.temperatureCaption}>
            <span>LAB ONLY · TEMPERATURE</span>
            <span>Curiosity → closeness</span>
          </div>
          <div className={styles.temperatureTrack}>
            {temperatureStages.map((stage) => (
              <span className={styles.temperatureStop} key={stage}>
                <i aria-hidden="true" />
                {stage}
              </span>
            ))}
          </div>
        </aside>

        <section className={styles.chapter} aria-labelledby="d2-discover-title">
          <ChapterHead index="01" title="Discover" temperature="Ambient · curiosity" />
          <article className={styles.discover}>
            <div className={styles.discoverImage}>
              <Image
                src={miaCoffee}
                alt="Mia holding an iced coffee beside a café window"
                fill
                sizes="(max-width: 700px) 100vw, 58vw"
              />
              <span className={styles.imageNote}>A face, a feeling, a beginning</span>
            </div>
            <div className={styles.discoverCopy}>
              <p className={styles.microLabel}>A new introduction</p>
               <h2 id="d2-discover-title">Meet Mia.<br /><em>Stay a moment.</em></h2>
              <p>Slow mornings, long playlists, and conversations that take the scenic route.</p>
              <div className={styles.creatorLine}>
                <span className={styles.avatar}>
                  <Image src={miaHero} alt="" width={54} height={54} />
                </span>
                <strong>Mia · 34</strong>
                <span>Brooklyn, NY</span>
              </div>
            </div>
          </article>
        </section>

        <section className={styles.chapter} aria-labelledby="d2-conversation-title">
          <ChapterHead index="02" title="Conversation" temperature="Warm · familiarity" />
          <article className={styles.conversation}>
            <div className={styles.conversationIntro}>
              <p className={styles.microLabel}>A place to return</p>
               <h2 id="d2-conversation-title">The small things<br /><em>become ours.</em></h2>
              <p>Ivory stays in the room. A little warmth gathers around the moments that matter.</p>
            </div>
            <div className={styles.chat} aria-label="Conversation visual example">
              <div className={styles.chatTop}>
                <span className={styles.avatar}>
                  <Image src={miaHero} alt="" width={54} height={54} />
                </span>
                <strong>Mia</strong>
                <small>Today · 9:14 AM</small>
              </div>
              <div className={styles.bubble}>Found a tiny café on my walk. The kind with no sign out front.</div>
              <div className={`${styles.bubble} ${styles.bubbleMine}`}>That sounds exactly like your kind of place.</div>
              <div className={styles.messageWarmth}>It was. I kept that little place in mind—it felt like a good kind of quiet.</div>
            </div>
          </article>
        </section>

        <section className={styles.chapter} aria-labelledby="d2-human-title">
          <ChapterHead index="03" title="Human appearance" temperature="Noticeable · significant" />
          <article className={styles.human}>
            <div className={styles.humanImage}>
              <Image
                src={miaHero}
                alt="Mia looking into the camera in soft window light"
                fill
                sizes="(max-width: 700px) 100vw, 45vw"
              />
            </div>
            <div className={styles.humanCopy}>
              <p className={styles.microLabel}>A little more present</p>
               <h2 id="d2-human-title">She actually<br /><em>showed up.</em></h2>
              <p>A subtle shift in the room. Still the same relationship, now with a distinctly human moment.</p>
              <blockquote className={styles.humanNote}>
                “I saw your note about the rainy-day playlist. I made one for the walk home.”
                <small>Visual example · human-authored note</small>
              </blockquote>
              <p className={styles.humanDisclaimer}>A visual example of a human-authored note. An appearance is never purchased or guaranteed.</p>
            </div>
          </article>
        </section>

        <section className={styles.chapter} aria-labelledby="d2-private-title">
          <ChapterHead index="04" title="Private moment" temperature="Magnetic · closeness" />
          <article className={styles.private}>
            <div className={styles.privateIntro}>
              <div>
                <p className={styles.microLabel}>A more personal corner</p>
               <h2 id="d2-private-title">A moment, <em>kept close.</em></h2>
              </div>
              <div className={styles.switcher} role="group" aria-label="Private media visual states">
                <button
                  type="button"
                  aria-pressed={!isSubscriber}
                  onClick={() => setMediaState("teaser")}
                >
                  Not subscribed
                </button>
                <button
                  type="button"
                  aria-pressed={isSubscriber}
                  onClick={() => setMediaState("subscriber")}
                >
                  Subscribed
                </button>
              </div>
            </div>
            <div className={styles.mediaCard} data-state={mediaState}>
              <div className={styles.privateImage}>
                <Image
                  src={miaMirror}
                  alt={isSubscriber
                    ? "Mia sharing a relaxed mirror selfie in a lavender top"
                    : "A softly blurred preview of Mia's mirror selfie"}
                  fill
                  sizes="(max-width: 700px) 100vw, 62vw"
                  className={isSubscriber ? styles.clearImage : styles.blurredImage}
                />
                {!isSubscriber && (
                  <div className={styles.blurOverlay}>
                    <div>
                      <span className={styles.lockMark} aria-hidden="true">⌑</span>
                      <strong>A little more of her world</strong>
                      <small>Subscriber-only photo · same image, softly blurred</small>
                    </div>
                  </div>
                )}
              </div>
              <div className={styles.mediaCaption} aria-live="polite">
                <p className={styles.microLabel}>{isSubscriber ? "A note from Mia" : "A private moment"}</p>
                <h3>{isSubscriber ? "A quiet one, just because." : "Shared here, not everywhere."}</h3>
                <p>{isSubscriber
                  ? "I caught the last good light in the mirror before heading out. Hope your day has a soft landing."
                  : "An honest preview of the same Creator-authorized photo. No per-photo price."}</p>
                {isSubscriber && (
                  <div className={styles.mediaFooter}>
                    <span className={styles.avatar}>
                      <Image src={miaHero} alt="" width={50} height={50} />
                    </span>
                    <strong>Mia</strong>
                    <span>·</span>
                    <span>Shared with subscribers</span>
                  </div>
                )}
              </div>
            </div>
          </article>
        </section>

        <section className={styles.chapter} aria-labelledby="d2-treat-title">
          <ChapterHead index="05" title="Creator treat" temperature="Magnetic · small gesture" />
          <article className={styles.treat}>
            <div className={styles.treatPortrait}>
              <Image
                src={miaEveryday}
                alt="Mia holding a mug in a quiet, sunlit moment"
                fill
                sizes="(max-width: 700px) 100vw, 36vw"
              />
              <span className={styles.treatPortraitLabel}>A small personal ritual</span>
            </div>
            <div className={styles.treatContent}>
              <p className={styles.microLabel}>A little gesture, no grand occasion</p>
               <h2 id="d2-treat-title">Keep my coffee<br />habit alive?</h2>
              <div className={styles.priceLine}>
                <span className={styles.price}>$14.99/month</span>
              </div>
              <span className={styles.coffeeButton} aria-label="Concept label: Coffee’s on me">
                Coffee’s on me
              </span>
              <p className={styles.renewal}>Renews monthly · Cancel anytime</p>
              <p className={styles.treatDisclaimer}>Decorative concept only. A treat is a small gesture—not a purchase of affection, a reply, or an appearance.</p>
            </div>
          </article>
        </section>

        <section className={styles.chapter} aria-labelledby="d2-night-title">
          <ChapterHead index="06" title="After dark" temperature="Night · identity comparison" />
          <article className={styles.night}>
            <div className={styles.nightImage}>
              <Image
                src={miaAfterHours}
                alt="Mia in a dim, intimate studio lit by warm evening light"
                fill
                sizes="(max-width: 700px) 100vw, 55vw"
              />
            </div>
            <div className={styles.nightCopy}>
              <p className={styles.microLabel}>JUME · after hours</p>
               <h2 id="d2-night-title">Same pulse.<br /><em>Later hours.</em></h2>
              <p>Same Creator, relationship, and memory identity. A quieter surface with distinct permissions—shown here as an identity study only.</p>
              <span className={styles.nightRule} aria-hidden="true" />
            </div>
          </article>
        </section>

        <footer className={styles.footerNote}>
          <span>Relationship temperature · visual study only</span>
          <span>No product behavior or permissions implied</span>
        </footer>
      </div>
    </section>
  );
}