"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import Image from "next/image";
import miaHero from "@/attached_assets/generated_images/mia-hero.jpg";
import miaMirror from "@/attached_assets/generated_images/mia-private-mirror.jpg";
import styles from "./MessengerLab.module.css";

type StateId = "day-one" | "established" | "heated" | "after-dark";

const states: { id: StateId; label: string; shortLabel: string }[] = [
  { id: "day-one", label: "Day 1 · Just Met", shortLabel: "Day 1" },
  { id: "established", label: "Established · She Knows Me", shortLabel: "Established" },
  { id: "heated", label: "Heated Tonight", shortLabel: "Heated Tonight" },
  { id: "after-dark", label: "After Dark", shortLabel: "After Dark" },
];

function SunMark() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="10" r="3.2" />
      <path d="M10 1.8v2M10 16.2v2M1.8 10h2m12.4 0h2M4.2 4.2l1.4 1.4m8.8 8.8 1.4 1.4m0-11.6-1.4 1.4m-8.8 8.8-1.4 1.4" />
    </svg>
  );
}

function MoonMark() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M16.9 12.3A7.3 7.3 0 0 1 7.7 3.1a7.3 7.3 0 1 0 9.2 9.2Z" />
    </svg>
  );
}

function VoiceWave() {
  return (
    <span className={styles.wave} aria-hidden="true">
      {[8, 13, 18, 11, 22, 15, 9, 17, 23, 12, 8, 16, 10, 20, 13, 8, 15, 10].map((height, index) => (
        <i key={index} style={{ height }} />
      ))}
    </span>
  );
}

export default function MessengerLab() {
  const [activeState, setActiveState] = useState<StateId>("established");
  const currentIndex = states.findIndex((item) => item.id === activeState);
  const state = states[currentIndex];
  const isAfterDark = activeState === "after-dark";
  const isEstablished = activeState !== "day-one";
  const isHeated = activeState === "heated" || isAfterDark;
  const coolingTimer = useRef<number | null>(null);

  function selectState(nextState: StateId) {
    if (coolingTimer.current !== null) {
      window.clearTimeout(coolingTimer.current);
      coolingTimer.current = null;
    }
    setActiveState(nextState);
  }

  function previewHeatCycle() {
    selectState("heated");
    coolingTimer.current = window.setTimeout(() => {
      coolingTimer.current = null;
      setActiveState("established");
    }, 1600);
  }

  useEffect(() => () => {
    if (coolingTimer.current !== null) window.clearTimeout(coolingTimer.current);
  }, []);

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const tabs = Array.from(
      event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [],
    );
    const current = tabs.indexOf(event.currentTarget);
    const next = event.key === "Home"
      ? 0
      : event.key === "End"
        ? tabs.length - 1
        : (current + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
    tabs[next]?.focus();
    const id = tabs[next]?.id.replace("jml-tab-", "") as StateId | undefined;
    if (id) selectState(id);
  }

  return (
    <section className={styles.lab} data-state={activeState} aria-labelledby="jml-title">
      <div className={styles.shell}>
        <header className={styles.labHeader}>
          <div className={styles.brandLockup}>
            <span className={styles.brandMark} aria-hidden="true">j</span>
            <span>JUME <em>/</em> Messenger Lab</span>
          </div>
          <span className={styles.devOnly}>Development-only visual study</span>
        </header>

        <div className={styles.intro}>
          <div>
            <p className={styles.eyebrow}>V0.1 · RELATIONSHIP ATMOSPHERE</p>
            <h2 id="jml-title">Same Mia.<br className={styles.mobileBreak} /> Different room.</h2>
          </div>
          <p className={styles.introNote}>
            One conversation, held constant. Feel how familiarity and the moment shift the space around it.
          </p>
        </div>

        <div className={styles.workspace}>
          <aside className={styles.labPanel} aria-label="Lab information and state controls">
            <div className={styles.panelHeading}>
              <span className={styles.labTag}>LAB INFORMATION</span>
              <span className={styles.fixtureNote}>Local fixture · no messages sent</span>
            </div>

            <div className={styles.statePicker}>
              <div className={styles.sectionLabel}>
                <span>Atmosphere study</span>
                <span className={styles.stepNote}>Select a state</span>
              </div>
              <div className={styles.tabs} role="tablist" aria-label="Messenger atmosphere states">
                {states.map((item, index) => (
                  <button
                    key={item.id}
                    id={`jml-tab-${item.id}`}
                    type="button"
                    role="tab"
                    aria-selected={activeState === item.id}
                    aria-controls="jml-messenger-panel"
                    tabIndex={activeState === item.id ? 0 : -1}
                    className={styles.stateTab}
                    onClick={() => selectState(item.id)}
                    onKeyDown={handleTabKeyDown}
                  >
                    <span className={styles.tabIndex}>0{index + 1}</span>
                    <span>{item.label}</span>
                    <span className={styles.tabArrow} aria-hidden="true">↗</span>
                  </button>
                ))}
              </div>
            </div>

            <dl className={styles.infoList}>
              <div>
                <dt>Relationship Depth</dt>
                <dd>{isEstablished ? "Established" : "Low"}</dd>
              </div>
              <div>
                <dt>Conversation Heat</dt>
                <dd>{isHeated ? "Temporarily high" : activeState === "day-one" ? "Low / moderate" : "Normal"}</dd>
              </div>
              <div>
                <dt>Surface</dt>
                <dd className={styles.surfaceValue}>
                  {isAfterDark ? <><MoonMark /> JUME After Dark</> : <><SunMark /> JUME</>}
                </dd>
              </div>
            </dl>

            <div className={styles.modelNote}>
              <span className={styles.noteRule} />
              <p>
                Heat can rise and cool <strong>within JUME</strong>. After Dark is another surface, always selected separately.
              </p>
            </div>

            <div className={styles.previewControls}>
              <span className={styles.sectionLabel}>Transition preview</span>
              <div className={styles.transitionRow}>
                <span className={styles.transitionSequence}>
                  Established <i aria-hidden="true">→</i> Heated Tonight <i aria-hidden="true">→</i> Established
                </span>
                <button
                  type="button"
                  onClick={previewHeatCycle}
                  aria-label="Preview Established, temporary Heated Tonight, then Established again"
                >
                  Preview
                </button>
              </div>
              <p className={styles.controlCaption}>A temporary change. The relationship depth stays established.</p>
              <button
                type="button"
                className={styles.darkSwitch}
                onClick={() => selectState("after-dark")}
                aria-label="Explicitly switch from Heated Tonight to the After Dark surface"
              >
                <span className={styles.darkSwitchIcon}><MoonMark /></span>
                <span><strong>Heated Tonight <span aria-hidden="true">→</span> After Dark</strong><small>Explicit surface selection</small></span>
                <span className={styles.darkSwitchArrow} aria-hidden="true">↗</span>
              </button>
            </div>
          </aside>

          <section
            id="jml-messenger-panel"
            className={styles.messenger}
            role="tabpanel"
            aria-labelledby={`jml-tab-${state.id}`}
          >
            <div className={styles.chatTopbar}>
              <div className={styles.backMark} aria-hidden="true">‹</div>
              <div className={styles.avatarWrap}>
                <Image className={styles.avatar} src={miaHero} alt="Mia" priority />
                <span className={styles.presenceDot} aria-hidden="true" />
              </div>
              <div className={styles.creatorHeading}>
                <strong>Mia</strong>
                <span>{isAfterDark ? "JUME After Dark" : "Your private space"}</span>
              </div>
              <div className={styles.moreButton} aria-hidden="true">
                <span /><span /><span />
              </div>
            </div>

            <div className={styles.chatMeta}>
              <span>{state.shortLabel}</span>
              <span className={styles.metaLine} />
              <span>{isAfterDark ? "A quieter room" : "Private conversation"}</span>
            </div>

            {isEstablished && (
              <div className={styles.sharedContext}>
                <span className={styles.contextGlyph} aria-hidden="true">↗</span>
                <span><strong>She remembered</strong> · your presentation</span>
              </div>
            )}

            <div className={styles.messages}>
              <div className={styles.dateDivider}><span>Yesterday</span></div>

              <div className={`${styles.messageRow} ${styles.subscriberRow}`}>
                <div className={styles.messageContent}>
                  <p className={styles.subscriberBubble}>huge presentation tomorrow 😭</p>
                  <time>9:14 PM</time>
                </div>
              </div>

              <div className={styles.dateDivider}><span>Today</span></div>

              <div className={`${styles.messageRow} ${styles.creatorRow}`}>
                <Image className={styles.messageAvatar} src={miaHero} alt="" />
                <div className={styles.messageContent}>
                  {isEstablished && <span className={styles.messageName}>Mia</span>}
                  <p className={styles.creatorBubble}>how’d the presentation go?</p>
                  <time>7:42 PM</time>
                </div>
              </div>

              <div className={`${styles.messageRow} ${styles.subscriberRow}`}>
                <div className={styles.messageContent}>
                  <p className={styles.subscriberBubble}>it went really well 😭 I think I nailed it</p>
                  <time>7:44 PM</time>
                </div>
              </div>

              <div className={`${styles.messageRow} ${styles.creatorRow} ${styles.humanMoment}`}>
                <Image className={styles.messageAvatar} src={miaHero} alt="" />
                <div className={styles.messageContent}>
                  <div className={styles.humanByline}><span className={styles.authoredMark} /> Mia <span>· human-authored example</span></div>
                  <p className={styles.humanMessage}>you nailed it 😭 knew you had it in you.</p>
                  <time>7:45 PM</time>
                </div>
              </div>

              <div className={styles.voiceMoment}>
                <div className={styles.voiceIdentity}>
                  <Image className={styles.voiceAvatar} src={miaHero} alt="" />
                  <div><strong>Mia</strong><span>Voice note · 0:08</span></div>
                </div>
                <div className={styles.voicePlayer} aria-label="Static voice-note specimen, eight seconds">
                  <span className={styles.playIcon} aria-hidden="true">▶</span>
                  <VoiceWave />
                  <span className={styles.voiceLength}>0:08</span>
                </div>
                <p>“I knew it. You sounded so ready when you told me about it.”</p>
              </div>

              <div className={`${styles.messageRow} ${styles.subscriberRow} ${styles.followupRow}`}>
                <div className={styles.messageContent}>
                  <p className={styles.subscriberBubble}>you remembered that I was nervous?</p>
                  <time>7:47 PM</time>
                </div>
              </div>

              <div className={`${styles.messageRow} ${styles.creatorRow}`}>
                <Image className={styles.messageAvatar} src={miaHero} alt="" />
                <div className={styles.messageContent}>
                  <span className={styles.messageName}>Mia</span>
                  <p className={styles.creatorBubble}>of course I did. I was thinking about you today.</p>
                  <time>7:48 PM</time>
                </div>
              </div>

              <figure className={styles.photoMoment}>
                <Image
                  className={styles.privatePhoto}
                  src={miaMirror}
                  alt="Mia sharing a casual mirror photo in her lavender top"
                  sizes="(max-width: 767px) 82vw, 390px"
                />
                <figcaption><span>Private photo · visual example</span><span>·</span><span>8:02 PM</span></figcaption>
              </figure>

              <div className={`${styles.messageRow} ${styles.creatorRow} ${styles.lastMessage}`}>
                <Image className={styles.messageAvatar} src={miaHero} alt="" />
                <div className={styles.messageContent}>
                  <p className={styles.creatorBubble}>okay, tell me everything. what was the best part?</p>
                  <time>8:03 PM</time>
                </div>
              </div>
            </div>

            <div className={styles.composer} aria-label="Static composer specimen">
              <button type="button" className={styles.addButton} aria-label="Attachment options are not active in this prototype" disabled>＋</button>
              <span className={styles.composerPlaceholder}>Message Mia…</span>
              <button type="button" className={styles.sendButton} aria-label="Sending is disabled in this prototype" disabled>
                <span aria-hidden="true">↑</span>
              </button>
            </div>
            <p className={styles.prototypeFootnote}>Static conversation specimen · no playback, media access, or sending</p>
          </section>
        </div>
        <footer className={styles.footerNote}>
          <span>JUME · VISUAL STUDY</span>
          <span>Depth is felt, not scored.</span>
          <span>Local deterministic fixture</span>
        </footer>
      </div>
    </section>
  );
}