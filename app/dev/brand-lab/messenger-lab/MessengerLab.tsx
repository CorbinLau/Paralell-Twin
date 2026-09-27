"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import Image from "next/image";
import miaHero from "@/attached_assets/generated_images/mia-hero.jpg";
import miaMirror from "@/attached_assets/generated_images/mia-private-mirror.jpg";
import styles from "./MessengerLab.module.css";

type StateId = "day-one" | "established" | "heated" | "after-dark";
type Speaker = "mia" | "you";

type MessageMoment =
  | { type: "text"; text: string }
  | { type: "photo"; alt: string }
  | { type: "voice"; duration: string; transcript: string };

type MessageCluster = {
  id: string;
  speaker: Speaker;
  moments: MessageMoment[];
  time?: string;
  humanAppearance?: boolean;
};

type ConversationDay = {
  label: string;
  clusters: MessageCluster[];
};

type LabState = {
  id: StateId;
  label: string;
  depth: string;
  rhythm: string;
  surface: string;
  note: string;
  conversation: ConversationDay[];
};

const states: Record<StateId, LabState> = {
  "day-one": {
    id: "day-one",
    label: "Just Met",
    depth: "Low",
    rhythm: "Light and playful",
    surface: "JUME",
    note: "Chemistry without shared history.",
    conversation: [
      {
        label: "Today",
        clusters: [
          {
            id: "new-you-1",
            speaker: "you",
            moments: [{ type: "text", text: "you actually reply fast 😂" }],
            time: "9:14 PM",
          },
          {
            id: "new-mia-1",
            speaker: "mia",
            moments: [{ type: "text", text: "sometimes. don’t get used to it" }],
            time: "9:15 PM",
          },
          {
            id: "new-you-2",
            speaker: "you",
            moments: [{ type: "text", text: "too late" }],
            time: "9:16 PM",
          },
          {
            id: "new-mia-2",
            speaker: "mia",
            moments: [{ type: "text", text: "dangerous answer" }],
            time: "9:16 PM",
          },
        ],
      },
    ],
  },
  established: {
    id: "established",
    label: "Established",
    depth: "Established",
    rhythm: "Easy back-and-forth",
    surface: "JUME",
    note: "Familiarity comes through in the conversation itself.",
    conversation: [
      {
        label: "Yesterday",
        clusters: [
          {
            id: "est-you-yesterday",
            speaker: "you",
            moments: [{ type: "text", text: "huge presentation tomorrow 😭" }],
            time: "9:14 PM",
          },
        ],
      },
      {
        label: "Today",
        clusters: [
          {
            id: "est-mia-1",
            speaker: "mia",
            moments: [{ type: "text", text: "how’d the presentation go?" }],
            time: "7:42 PM",
          },
          {
            id: "est-you-1",
            speaker: "you",
            moments: [{ type: "text", text: "it went really well 😭 I think I nailed it" }],
            time: "7:44 PM",
          },
          {
            id: "est-mia-human",
            speaker: "mia",
            moments: [{ type: "text", text: "you nailed it 😭 knew you had it in you." }],
            time: "7:45 PM",
            humanAppearance: true,
          },
          {
            id: "est-you-2",
            speaker: "you",
            moments: [{ type: "text", text: "you remembered I was nervous?" }],
            time: "7:47 PM",
          },
          {
            id: "est-mia-2",
            speaker: "mia",
            moments: [
              { type: "text", text: "of course I did." },
              {
                type: "voice",
                duration: "0:08",
                transcript: "I could hear you smiling when you told me. You were ready.",
              },
            ],
            time: "7:49 PM",
          },
        ],
      },
    ],
  },
  heated: {
    id: "heated",
    label: "Heated Tonight",
    depth: "Established",
    rhythm: "Short, closely clustered replies",
    surface: "JUME",
    note: "The pace changes for tonight; the relationship does not.",
    conversation: [
      {
        label: "Tonight",
        clusters: [
          {
            id: "heat-mia-1",
            speaker: "mia",
            moments: [{ type: "text", text: "you said you were turning in early after that big day" }],
            time: "11:41 PM",
          },
          {
            id: "heat-you-1",
            speaker: "you",
            moments: [{ type: "text", text: "you’re still here too" }],
            time: "11:42 PM",
          },
          {
            id: "heat-mia-2",
            speaker: "mia",
            moments: [
              { type: "text", text: "that’s not an answer" },
              { type: "text", text: "I asked first" },
            ],
            time: "11:42 PM",
          },
          {
            id: "heat-you-2",
            speaker: "you",
            moments: [{ type: "text", text: "maybe you’re the reason" }],
            time: "11:43 PM",
          },
          {
            id: "heat-mia-3",
            speaker: "mia",
            moments: [
              { type: "text", text: "careful" },
              { type: "text", text: "you’re getting very good at this" },
            ],
            time: "11:43 PM",
            humanAppearance: true,
          },
          {
            id: "heat-you-3",
            speaker: "you",
            moments: [{ type: "text", text: "that doesn’t sound like a warning" }],
            time: "11:44 PM",
          },
          {
            id: "heat-mia-4",
            speaker: "mia",
            moments: [{ type: "text", text: "then stay and tell me what it sounds like" }],
            time: "11:44 PM",
          },
        ],
      },
    ],
  },
  "after-dark": {
    id: "after-dark",
    label: "After Dark",
    depth: "Established",
    rhythm: "Unhurried, close exchange",
    surface: "JUME After Dark",
    note: "The same relationship, in a more private room.",
    conversation: [
      {
        label: "Late tonight",
        clusters: [
          {
            id: "dark-you-1",
            speaker: "you",
            moments: [{ type: "text", text: "one more question, then I’m actually going" }],
            time: "11:52 PM",
          },
          {
            id: "dark-mia-1",
            speaker: "mia",
            moments: [{ type: "text", text: "you said that three questions ago" }],
            time: "11:53 PM",
          },
          {
            id: "dark-you-2",
            speaker: "you",
            moments: [{ type: "text", text: "and you’re still here" }],
            time: "11:54 PM",
          },
          {
            id: "dark-mia-2",
            speaker: "mia",
            moments: [
              { type: "text", text: "I like having you here when it gets quiet" },
              { type: "text", text: "I changed into something comfortable. wanted you to see." },
              {
                type: "photo",
                alt: "Mia sharing a relaxed mirror photo at home in her lavender top",
              },
            ],
            time: "11:56 PM",
            humanAppearance: true,
          },
          {
            id: "dark-you-3",
            speaker: "you",
            moments: [{ type: "text", text: "you make it hard to call it a night" }],
            time: "11:58 PM",
          },
          {
            id: "dark-mia-3",
            speaker: "mia",
            moments: [{ type: "text", text: "I wasn’t trying to help you leave" }],
            time: "11:59 PM",
          },
        ],
      },
    ],
  },
};

const stateOrder: StateId[] = ["day-one", "established", "heated", "after-dark"];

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
  const bars = [7, 12, 18, 10, 15, 22, 11, 8, 17, 13, 20, 9, 15, 7, 12, 18, 10, 15];
  return (
    <span className={styles.wave} aria-hidden="true">
      {bars.map((height, index) => (
        <i key={index} style={{ height }} />
      ))}
    </span>
  );
}

function Moment({ moment }: { moment: MessageMoment }) {
  if (moment.type === "text") {
    return <p className={styles.messageText}>{moment.text}</p>;
  }

  if (moment.type === "photo") {
    return (
      <figure className={styles.photoMoment}>
        <Image
          className={styles.privatePhoto}
          src={miaMirror}
          alt={moment.alt}
          sizes="(max-width: 767px) 92vw, (max-width: 1100px) 65vw, 540px"
        />
      </figure>
    );
  }

  return (
    <div className={styles.voiceMoment}>
      <button
        type="button"
        className={styles.playButton}
        disabled
        aria-label="Static voice note from Mia. Audio playback is not included in this study."
      >
        <span aria-hidden="true">▶</span>
      </button>
      <div className={styles.voiceBody}>
        <div className={styles.voiceTopline}>
          <span>Mia’s voice</span>
          <span className={styles.voiceLength}>{moment.duration}</span>
        </div>
        <VoiceWave />
        <p className={styles.transcript}>“{moment.transcript}”</p>
      </div>
    </div>
  );
}

export default function MessengerLab() {
  const [activeState, setActiveState] = useState<StateId>("established");
  const [labelsHidden, setLabelsHidden] = useState(false);
  const coolingTimer = useRef<number | null>(null);
  const state = states[activeState];
  const isAfterDark = activeState === "after-dark";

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
    }, 1800);
  }

  useEffect(
    () => () => {
      if (coolingTimer.current !== null) window.clearTimeout(coolingTimer.current);
    },
    [],
  );

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const tabs = Array.from(
      event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [],
    );
    const current = tabs.indexOf(event.currentTarget);
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? tabs.length - 1
          : (current + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length;
    tabs[next]?.focus();
    const id = tabs[next]?.id.replace("jml-v02-tab-", "") as StateId | undefined;
    if (id) selectState(id);
  }

  return (
    <section
      className={styles.lab}
      data-state={activeState}
      data-labels-hidden={labelsHidden}
      aria-labelledby="jml-v02-title"
    >
      <div className={styles.shell}>
        <header className={styles.labHeader}>
          <div className={styles.brandLockup}>
            <span className={styles.brandMark} aria-hidden="true">
              j
            </span>
            <span>
              JUME <em>/</em> Messenger Lab
            </span>
          </div>
          <button
            type="button"
            className={styles.labelToggle}
            aria-controls="jml-v02-controls"
            aria-pressed={labelsHidden}
            onClick={() => setLabelsHidden((hidden) => !hidden)}
          >
            {labelsHidden ? "Show lab labels" : "Hide Lab Labels"}
          </button>
        </header>

        <div className={styles.intro}>
          <div>
            <p className={styles.eyebrow}>V0.2 · RELATIONSHIP IN MOTION</p>
            <h2 id="jml-v02-title">
              One relationship.
              <br className={styles.mobileBreak} /> In motion.
            </h2>
          </div>
          <p className={styles.introNote}>
            Familiarity, timing, Mia’s presence, and the moment itself shape the conversation. Color
            follows.
          </p>
        </div>

        <div className={styles.workspace}>
          <aside
            className={styles.labPanel}
            id="jml-v02-controls"
            aria-label="Lab information and state controls"
          >
            <div className={styles.panelHeading}>
              <span className={styles.labTag}>LAB CONTROLS</span>
              <span className={styles.fixtureNote}>Local scenes · static only</span>
            </div>

            <div className={styles.statePicker}>
              <div className={styles.sectionLabel}>
                <span>Relationship moments</span>
                <span className={styles.stepNote}>Choose a scene</span>
              </div>
              <div className={styles.tabs} role="tablist" aria-label="Messenger relationship states">
                {stateOrder.map((id, index) => (
                  <button
                    key={id}
                    id={`jml-v02-tab-${id}`}
                    type="button"
                    role="tab"
                    aria-selected={activeState === id}
                    aria-controls="jml-v02-thread"
                    tabIndex={activeState === id ? 0 : -1}
                    className={styles.stateTab}
                    onClick={() => selectState(id)}
                    onKeyDown={handleTabKeyDown}
                  >
                    <span className={styles.tabIndex}>0{index + 1}</span>
                    <span>{states[id].label}</span>
                    <span className={styles.tabArrow} aria-hidden="true">
                      ↗
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <dl className={styles.infoList}>
              <div>
                <dt>Relationship depth</dt>
                <dd>{state.depth}</dd>
              </div>
              <div>
                <dt>Conversation rhythm</dt>
                <dd>{state.rhythm}</dd>
              </div>
              <div>
                <dt>Surface</dt>
                <dd className={styles.surfaceValue}>
                  {isAfterDark ? (
                    <>
                      <MoonMark /> {state.surface}
                    </>
                  ) : (
                    <>
                      <SunMark /> {state.surface}
                    </>
                  )}
                </dd>
              </div>
            </dl>

            <p className={styles.modelNote}>
              <span className={styles.noteRule} aria-hidden="true" />
              <span>
                Atmosphere = history + memory + rhythm + human presence + media + environment.
              </span>
            </p>
            <p className={styles.stateNote}>{state.note}</p>

            <div className={styles.previewControls}>
              <span className={styles.sectionLabel}>Temporary rhythm change</span>
              <button
                type="button"
                className={styles.previewButton}
                onClick={previewHeatCycle}
                aria-label="Preview a quicker conversation rhythm, then return to Established"
              >
                Preview quicker replies
                <span aria-hidden="true">↗</span>
              </button>
              <p className={styles.controlCaption}>
                It settles back to Established; the relationship depth stays the same.
              </p>
            </div>
            <p className={styles.fixtureFootnote}>No messages sent · no media delivered</p>
          </aside>

          <section
            id="jml-v02-thread"
            className={styles.messenger}
            role="tabpanel"
            aria-labelledby={`jml-v02-tab-${state.id}`}
          >
            <div className={styles.chatTopbar}>
              <div className={styles.avatarWrap}>
                <Image className={styles.avatar} src={miaHero} alt="Mia" priority />
              </div>
              <div className={styles.creatorHeading}>
                <strong>Mia</strong>
                <span>private conversation</span>
              </div>
              <span className={styles.moreMark} aria-hidden="true">
                ···
              </span>
            </div>

            <div className={styles.messages} aria-label={`Conversation with Mia: ${state.label}`}>
              {state.conversation.map((day) => (
                <section className={styles.conversationDay} key={day.label} aria-label={day.label}>
                  <p className={styles.dayLabel}>{day.label}</p>
                  <ol className={styles.thread}>
                    {day.clusters.map((cluster) => {
                      const isMia = cluster.speaker === "mia";
                      const clusterClass = [
                        styles.messageCluster,
                        isMia ? styles.miaCluster : styles.youCluster,
                        cluster.humanAppearance ? styles.humanAppearance : "",
                      ]
                        .filter(Boolean)
                        .join(" ");

                      return (
                        <li className={clusterClass} key={cluster.id}>
                          {isMia && (
                            <Image
                              className={styles.messageAvatar}
                              src={miaHero}
                              alt=""
                              aria-hidden="true"
                            />
                          )}
                          <div className={styles.clusterBody}>
                            {isMia && <span className={styles.messageName}>Mia</span>}
                            <div className={styles.clusterMoments}>
                              {cluster.moments.map((moment, index) => (
                                <Moment key={`${cluster.id}-${moment.type}-${index}`} moment={moment} />
                              ))}
                            </div>
                            {cluster.time && (
                              <time className={styles.messageTime}>{cluster.time}</time>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                </section>
              ))}
            </div>

            <div className={styles.composer} aria-label="Static message composer">
              <button
                type="button"
                className={styles.addButton}
                aria-label="Attachments are not active in this study"
                disabled
              >
                +
              </button>
              <span className={styles.composerPlaceholder}>Message Mia…</span>
              <button
                type="button"
                className={styles.sendButton}
                aria-label="Sending is not active in this study"
                disabled
              >
                <span aria-hidden="true">↑</span>
              </button>
            </div>
          </section>
        </div>
        <footer className={styles.footerNote}>
          <span>JUME · VISUAL STUDY</span>
          <span>{state.label} · Local deterministic fixture</span>
        </footer>
      </div>
    </section>
  );
}