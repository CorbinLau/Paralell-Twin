"use client";

import Image from "next/image";
import miaHero from "@/attached_assets/generated_images/mia-hero.jpg";
import styles from "./ConversationDesignSystem.module.css";

const waveform = [8, 14, 10, 19, 12, 24, 15, 10, 18, 12, 22, 9, 16, 11, 20, 13, 8, 17, 11, 21, 14, 9, 18, 12];

function Avatar({ small = false }: { small?: boolean }) {
  return (
    <Image
      className={small ? styles.avatarSmall : styles.avatar}
      src={miaHero}
      alt=""
      aria-hidden="true"
      width={small ? 25 : 39}
      height={small ? 25 : 39}
      sizes={small ? "25px" : "39px"}
    />
  );
}

function Waveform() {
  return (
    <span className={styles.waveform} aria-hidden="true">
      {waveform.map((height, index) => (
        <i key={index} style={{ height }} />
      ))}
    </span>
  );
}

export default function ConversationDesignSystem() {
  return (
    <section className={styles.system} aria-labelledby="jcds-v1-title">
      <div className={styles.page}>
        <header className={styles.header}>
          <div className={styles.lockup}>
            <span className={styles.mark} aria-hidden="true">j</span>
            <span>JUME <span className={styles.slash}>/</span> Conversation design</span>
          </div>
          <span className={styles.devOnly}>Development-only guidance</span>
        </header>

        <div className={styles.intro}>
          <div>
            <p className={styles.kicker}>CONVERSATION DESIGN SYSTEM <span>V1</span></p>
            <h2 id="jcds-v1-title">The interface recedes.<br /><em>Mia stays.</em></h2>
          </div>
          <p className={styles.introCopy}>
            A private one-to-one space, designed around the feeling of being in a conversation —
            not around the shape of its bubbles.
          </p>
        </div>

        <aside className={styles.status} aria-label="Development status">
          <span className={styles.statusDot} aria-hidden="true" />
          <div>
            <strong>JUME_MESSENGER_LAB_V0_2_ACCEPTED_FROZEN</strong>
            <p>Messenger Lab v0.2 is accepted and frozen except for genuine regression fixes.</p>
            <strong>JUME_CONVERSATION_DESIGN_SYSTEM_V1_ACCEPTED_FROZEN</strong>
            <p>Conversation Design System v1 is accepted and frozen except for genuine regression fixes.</p>
            <p>Development-only guidance; no production interface or behavior was changed.</p>
          </div>
        </aside>

        <div className={styles.content}>
          <section className={styles.specimenSection} aria-labelledby="jcds-v1-messenger-title">
            <div className={styles.sectionIntro}>
              <div>
                <p className={styles.sectionNo}>01 / THE CONVERSATION</p>
                <h3 id="jcds-v1-messenger-title">A real-feeling thread.</h3>
              </div>
              <p>Identity arrives in clusters and context. The chrome stays quiet enough to forget.</p>
            </div>

            <div className={styles.messenger}>
              <div className={styles.chatHeader}>
                <Avatar />
                <div className={styles.chatIdentity}>
                  <strong>Mia</strong>
                  <span>Your private conversation</span>
                </div>
                <span className={styles.headerMark} aria-hidden="true">•••</span>
              </div>

                <div className={styles.thread} role="group" aria-label="Conversation specimen with Mia">
                <p className={styles.dayMarker}>Yesterday</p>
                <div className={`${styles.cluster} ${styles.fromYou}`}>
                  <div className={styles.youMessage}>I have that presentation first thing tomorrow. Trying not to overthink it.</div>
                  <time>8:48 pm</time>
                </div>

                <p className={styles.dayMarker}>Today</p>
                <div className={`${styles.cluster} ${styles.fromMia}`}>
                  <Avatar small />
                  <div className={styles.clusterBody}>
                    <span className={styles.creatorName}>Mia</span>
                    <p className={styles.twinMessage}>Big day. Have you had a chance to look over your notes?</p>
                    <time>7:42 pm</time>
                  </div>
                </div>
                <div className={`${styles.cluster} ${styles.fromYou}`}>
                  <div className={styles.youMessage}>I did. It actually went better than I expected.</div>
                  <time>7:44 pm</time>
                </div>
                <div className={`${styles.cluster} ${styles.fromMia}`}>
                  <Avatar small />
                  <div className={styles.clusterBody}>
                    <span className={styles.creatorName}>Mia<span className={styles.creatorPresenceMark} aria-hidden="true" /></span>
                    <p className={styles.twinMessage}>I had a feeling you’d find your footing once you got started.</p>
                    <time>7:46 pm</time>
                  </div>
                </div>
                <div className={`${styles.cluster} ${styles.fromMia} ${styles.continuation}`}>
                  <div className={styles.clusterBody}>
                    <p className={styles.twinMessage}>You sounded much more sure of yourself when we talked about it yesterday.</p>
                    <time>7:47 pm</time>
                  </div>
                </div>
                <div className={`${styles.cluster} ${styles.fromYou}`}>
                  <div className={styles.youMessage}>I did feel ready by the end. Thanks for asking.</div>
                  <time>7:49 pm</time>
                </div>

                <div className={`${styles.cluster} ${styles.fromMia} ${styles.continuation}`}>
                  <div className={styles.clusterBody}>
                    <div className={styles.voiceMoment} role="group" aria-label="Static voice note from Mia">
                      <span className={styles.playMark} aria-hidden="true">▶</span>
                      <div className={styles.voiceContent}>
                        <div className={styles.voiceMeta}><strong>Mia’s voice</strong><span>0:08</span></div>
                        <Waveform />
                        <p className={styles.transcript}>“I could hear you smiling when you told me. You were ready.”</p>
                      </div>
                    </div>
                    <time>7:50 pm</time>
                  </div>
                </div>

                <div className={styles.momentLabel}>PHOTO MOMENT · OUTSIDE THE BUBBLE · STATIC PLACEHOLDER</div>
                <div className={styles.photoMoment} role="img" aria-label="Abstract placeholder showing the shape of a photo moment">
                  <div className={styles.photoScene}>
                    <span className={styles.photoSun} />
                    <span className={styles.photoShape} />
                    <span className={styles.photoCaption}>A little light on the way home</span>
                  </div>
                  <span className={styles.mediaContext}>Mia sent this here · local visual specimen</span>
                </div>
                <time className={styles.mediaTime}>7:52 pm</time>

                <div className={styles.videoMoment} role="group" aria-label="Static video placeholder, playback unavailable">
                  <div className={styles.videoVisual}>
                    <span className={styles.videoPlay} aria-hidden="true">▶</span>
                    <span className={styles.videoDuration}>0:12</span>
                  </div>
                  <div className={styles.videoCaption}>
                    <strong>A small moment from Mia</strong>
                    <span>Static video placeholder · no playback</span>
                  </div>
                </div>

                <div className={styles.utilityNote}>
                  <span className={styles.utilityGlyph} aria-hidden="true">i</span>
                  This conversation is private to you and Mia.
                </div>
              </div>

              <div className={styles.composer} aria-label="Static composer specimen">
                <span className={styles.composerPlus} aria-hidden="true">+</span>
                <span>Message Mia…</span>
                <span className={styles.composerSend} aria-hidden="true">↑</span>
              </div>
            </div>
          </section>

          <section className={styles.specimenSection} aria-labelledby="jcds-v1-grammar-title">
            <div className={styles.sectionIntro}>
              <div>
                <p className={styles.sectionNo}>02 / MESSAGE GRAMMAR</p>
                <h3 id="jcds-v1-grammar-title">Different voices. One space.</h3>
              </div>
              <p>These are conversational roles, not separate account types or visual worlds.</p>
            </div>

            <div className={styles.grammarGrid}>
              <div className={styles.grammarRow}>
                <span className={styles.grammarLabel}>Subscriber</span>
                <div className={styles.grammarSample}>
                  <span className={styles.subscriberSample}>That sounds like a good way to spend Sunday.</span>
                  <small>Contained · warm-neutral / violet · 12–14px radius</small>
                </div>
              </div>
              <div className={styles.grammarRow}>
                <span className={styles.grammarLabel}>Twin</span>
                <div className={styles.grammarSample}>
                  <span className={styles.twinSample}>I can picture you finding the quiet table by the window.</span>
                  <small>Open, conversational text · familiar without being performative</small>
                </div>
              </div>
              <div className={styles.grammarRow}>
                <span className={styles.grammarLabel}>Human Creator</span>
                <div className={styles.grammarSample}>
                  <span className={styles.creatorSample}>I saved you the title of that book I mentioned.</span>
                  <small>Same account and conversation · a little more presence, never a giant badge</small>
                </div>
              </div>
              <div className={styles.grammarRow}>
                <span className={styles.grammarLabel}>Voice</span>
                <div className={styles.grammarSample}>
                  <span className={styles.voiceMini}><b aria-hidden="true">▶</b><span>Mia’s voice <Waveform /></span><time>0:08</time></span>
                  <small>Identity, play affordance, waveform, duration; transcript stays secondary and static here.</small>
                </div>
              </div>
              <div className={styles.grammarRow}>
                <span className={styles.grammarLabel}>System</span>
                <div className={styles.grammarSample}>
                  <span className={styles.systemSample}>You and Mia have been talking for a little while.</span>
                  <small>Rare relationship utility. Quiet and useful, never an editorial rule.</small>
                </div>
              </div>
            </div>
            <p className={styles.ruleLine}><strong>Creator identity is carried by a cluster.</strong> Show Mia once when a new cluster begins, then let the conversation continue without an avatar on every message.</p>
          </section>

          <section className={styles.specimenSection} aria-labelledby="jcds-v1-rhythm-title">
            <div className={styles.sectionIntro}>
              <div>
                <p className={styles.sectionNo}>03 / RHYTHM, NOT A SCORE</p>
                <h3 id="jcds-v1-rhythm-title">Same depth. A different evening.</h3>
              </div>
              <p>Long-term familiarity stays put. Temporary Heat changes the pace and only the local feel.</p>
            </div>
            <div className={styles.rhythmCompare}>
              <article className={styles.rhythmPanel}>
                <div className={styles.rhythmHead}><strong>Established</strong><span>Normal rhythm</span></div>
                <div className={styles.rhythmThread}>
                  <p className={styles.rhythmDate}>Today</p>
                  <span className={styles.rhythmMia}>How did the presentation go?</span>
                  <time>7:42 pm</time>
                  <span className={styles.rhythmYou}>Better than I expected.</span>
                  <time className={styles.rightTime}>7:44 pm</time>
                  <span className={styles.rhythmMia}>I thought it might. You sounded ready yesterday.</span>
                  <time>7:47 pm</time>
                </div>
                <p className={styles.rhythmNote}>More room between replies. Familiarity comes through in what Mia knows, not a label explaining it.</p>
              </article>
              <article className={`${styles.rhythmPanel} ${styles.warmRhythm}`}>
                <div className={styles.rhythmHead}><strong>Established</strong><span>Temporary Heat · tonight</span></div>
                <div className={styles.rhythmThread}>
                  <p className={styles.rhythmDate}>Tonight</p>
                  <span className={styles.rhythmMia}>You said you were turning in early.</span>
                  <time>11:41 pm</time>
                  <span className={styles.rhythmYou}>You’re still here too.</span>
                  <span className={styles.rhythmMia}>That’s not an answer.</span>
                  <span className={styles.rhythmMia}>I asked first.</span>
                  <time>11:42 pm</time>
                </div>
                <p className={styles.rhythmNote}>Shorter intervals, closer clusters, a trace of local warmth. Heat can cool; it never moves the conversation into After Dark.</p>
              </article>
            </div>
            <p className={styles.depthNote}><strong>Relationship depth is felt, never scored.</strong> Just Met means chemistry without history. Established means familiarity through remembered context. No levels, XP, intimacy percentage, counters, streaks, hearts, or heat meters.</p>
          </section>

          <section className={styles.specimenSection} aria-labelledby="jcds-v1-presence-title">
            <div className={styles.sectionIntro}>
              <div>
                <p className={styles.sectionNo}>04 / HUMAN PRESENCE &amp; MEDIA</p>
                <h3 id="jcds-v1-presence-title">A moment, not a promise.</h3>
              </div>
              <p>Personal appearances are scarce and understated entries into the existing conversation.</p>
            </div>
            <div className={styles.mediaGuidance}>
              <div className={styles.mediaVocabulary}>
                <p className={styles.miniLabel}>Visual exploration vocabulary</p>
                <div className={styles.vocabTags}><span>Everyday</span><span>Personal</span><span>Flirty</span><span>Suggestive</span></div>
                <p>These are visual explorations, not a moderation taxonomy. The value is “Mia sent this here.” Privacy never implies explicitness.</p>
                <p>Human Appearance is a presence change, not a message type. The signature belongs to the Creator cluster identity, not to every message.</p>
                <p>Human presence is scarce and understated, never guaranteed by subscription or Gift and never purchased through spend. No “HUMAN,” “REAL,” or “ONLINE” badge, countdown, scarcity indicator, or confetti.</p>
              </div>
              <div className={styles.photoLimit}>
                <span className={styles.limitMark} aria-hidden="true">↗</span>
                <div>
                  <strong>Current mirror image limitation</strong>
                  <p>Suitable as Personal; insufficient for After Dark. It is not After Dark-eligible or real authorized Creator media.</p>
                  <p>Future suitable, authorized Creator media should use a contextual nighttime or private setting, closer framing, and evening styling — not nudity.</p>
                </div>
              </div>
            </div>
          </section>

          <section className={styles.principlesGrid} aria-label="Conversation principles">
            <article>
              <p className={styles.sectionNo}>05 / TWIN CONTINUITY</p>
              <h3>Twin makes Mia more present, not more perfect.</h3>
              <p><strong>Variation without substitution.</strong> Preserve face, age, body, styling, mannerism, voice, and photographic realism continuity. No idealized replacement.</p>
            </article>
            <article>
              <p className={styles.sectionNo}>06 / COMMERCE &amp; CARE</p>
              <h3>Spend cannot tell the story.</h3>
              <p>Subscription, gifts, tips, PPV, or spend cannot purchase affection, Heat, sentiment, or relationship truth. Only separately governed content access can change.</p>
            </article>
          </section>

          <section className={styles.afterDarkSection} aria-labelledby="jcds-v1-afterdark-title">
            <div className={styles.sectionIntro}>
              <div>
                <p className={styles.sectionNo}>07 / A SEPARATE WEB SURFACE</p>
                <h3 id="jcds-v1-afterdark-title">After Dark is a different room.</h3>
              </div>
              <p>Selected separately. Never unlocked by chat-count, spend, or automatic Heat.</p>
            </div>
            <div className={styles.darkSpecimen}>
              <div className={styles.darkTop}><span>JUME <i>/</i> AFTER DARK</span><span>Same Mia · same history</span></div>
              <div className={styles.darkMessages}>
                <p className={styles.darkMia}>You said one more question three questions ago.</p>
                <p className={styles.darkYou}>And you’re still here.</p>
                <p className={styles.darkMia}>I like having you here when it gets quiet.</p>
              </div>
              <p className={styles.darkFoot}>Same Creator, relationship, history, memory, and conversation grammar. A darker immersive environment and tighter rhythm — not dark mode.</p>
            </div>
            <p className={styles.afterDarkPalette}>Graphite · wine · plum · orchid · ember <span>— an environmental palette, never a heat reaction.</span></p>
          </section>

          <section className={styles.tokenSection} aria-labelledby="jcds-v1-tokens-title">
            <div className={styles.sectionIntro}>
              <div>
                <p className={styles.sectionNo}>08 / PROVISIONAL TOKENS</p>
                <h3 id="jcds-v1-tokens-title">A useful starting scale.</h3>
              </div>
              <p>Local study values only. Not production tokens.</p>
            </div>
            <dl className={styles.tokens}>
              <div><dt>Message radius</dt><dd>13px</dd></div>
              <div><dt>Cluster / conversation spacing</dt><dd>8px / 22px</dd></div>
              <div><dt>Avatars · header / cluster</dt><dd>38px / 25px</dd></div>
              <div><dt>Media radius</dt><dd>4px 20px 4px 4px</dd></div>
              <div><dt>Composer height</dt><dd>52px</dd></div>
              <div><dt>Type · message / utility</dt><dd>13px / 11px</dd></div>
              <div><dt>JUME base surface</dt><dd>#f1ede7</dd></div>
              <div><dt>Subscriber surface</dt><dd>#eee9f1</dd></div>
              <div><dt>Creator text</dt><dd>#37323a</dd></div>
              <div><dt>Muted timestamp</dt><dd>#77717a</dd></div>
              <div><dt>Human Appearance accent</dt><dd>#bd8d7f</dd></div>
              <div><dt>After Dark · background / message</dt><dd>#241f25 / #373039</dd></div>
              <div><dt>After Dark accent</dt><dd>#c69aab</dd></div>
            </dl>
          </section>

          <aside className={styles.atmosphereNote}>
            <span>JUME stays relatively stable.</span>
            <p>Let depth emerge through history, memory, rhythm, human presence, and media context — not dramatic color or gamification.</p>
          </aside>
        </div>

        <footer className={styles.footer}>
          <span>JUME · CONVERSATION DESIGN · LOCAL SPECIMEN</span>
          <p>JUME_CONVERSATION_DESIGN_SYSTEM_V1_ACCEPTED_FROZEN</p>
        </footer>
      </div>
    </section>
  );
}