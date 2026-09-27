"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import CreatorStudioNavigation from "@/components/creator-platform/CreatorStudioNavigation";

type Key = "real_me" | "midnight_me" | "parallel_me";
type EmojiLevel = "low" | "medium" | "high";
type Persona = {
  id: string; key: Key; name: string; tagline: string; description: string;
  warmth: number; playfulness: number; flirtation: number; directness: number;
  humour: number; emojiLevel: EmojiLevel; active: boolean;
  createdAt: string; updatedAt: string;
};
type Editable = Pick<Persona, "name" | "tagline" | "description" | "warmth" | "playfulness" |
  "flirtation" | "directness" | "humour" | "emojiLevel" | "active">;
type Trait = "warmth" | "playfulness" | "flirtation" | "directness" | "humour";

const traits: { key: Trait; title: string; explanation: string }[] = [
  { key: "warmth", title: "Warmth", explanation: "How openly affectionate does this side of you sound?" },
  { key: "playfulness", title: "Playfulness", explanation: "How teasing and spontaneous does this side feel?" },
  { key: "flirtation", title: "Flirtation", explanation: "How much romantic tension comes through, without changing your boundaries?" },
  { key: "directness", title: "Directness", explanation: "How directly does this side say what you mean?" },
  { key: "humour", title: "Humour", explanation: "How often does humour enter the conversation?" },
];

function editable(persona: Persona): Editable {
  const { name, tagline, description, warmth, playfulness, flirtation, directness, humour, emojiLevel, active } = persona;
  return { name, tagline, description, warmth, playfulness, flirtation, directness, humour, emojiLevel, active };
}

function example(persona: Editable) {
  const opening = persona.playfulness >= 65
    ? "You know how to make me smile. "
    : persona.warmth >= 65
      ? "That means a lot to hear. "
      : "I hear you. ";
  const ending = persona.emojiLevel === "high" ? " ✨" : persona.emojiLevel === "medium" ? " ♡" : "";
  return `${opening}I’m glad you told me—I like talking with you here.${ending}`;
}

export default function PersonaStudioPage() {
  const [personas, setPersonas] = useState<Persona[] | null>(null);
  const [edits, setEdits] = useState<Partial<Record<Key, Editable>>>({});
  const [selected, setSelected] = useState<Key>("real_me");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const response = await fetch("/api/creator/personas", { cache: "no-store" });
      if (!response.ok) throw new Error(response.status === 404
        ? "Persona editing is available in the development prototype only."
        : "Your sides could not be loaded. Please try again.");
      const data = await response.json() as { personas?: Persona[] };
      if (!Array.isArray(data.personas) || data.personas.length > 3 ||
          new Set(data.personas.map((item) => item.key)).size !== data.personas.length ||
          !data.personas.every((item) => typeof item.name === "string" && typeof item.tagline === "string" &&
            typeof item.description === "string" && typeof item.active === "boolean" &&
            ["real_me", "midnight_me", "parallel_me"].includes(item.key) &&
            traits.every((trait) => typeof item[trait.key] === "number"))) {
        throw new Error("Your sides could not be loaded. Please try again.");
      }
      setPersonas(data.personas);
      setEdits(Object.fromEntries(data.personas.map((item) => [item.key, editable(item)])));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Your sides could not be loaded.");
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const current = personas?.find((item) => item.key === selected);
  const draft = edits[selected];
  const changed = current && draft && JSON.stringify(editable(current)) !== JSON.stringify(draft);

  function change<K extends keyof Editable>(key: K, value: Editable[K]) {
    setEdits((before) => {
      const previous = before[selected];
      return previous ? { ...before, [selected]: { ...previous, [key]: value } } : before;
    });
    setNotice(null);
  }

  async function save() {
    if (!draft || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/creator/personas/${selected}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const data = await response.json() as { persona?: Persona; error?: string };
      if (!response.ok) throw new Error(data.error ?? "This side could not be saved.");
      if (!data.persona || data.persona.key !== selected) throw new Error("Could not confirm your changes.");
      setPersonas((before) => before?.map((item) => item.key === selected ? data.persona! : item) ?? null);
      setEdits((before) => ({ ...before, [selected]: editable(data.persona!) }));
      setNotice(`${data.persona.name} was saved.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save this side.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Nav />
      <main className="container canonPage">
        <CreatorStudioNavigation />
        <Link className="backLink" href="/creator/dashboard">← Back to your space</Link>
        <div className="canonHero">
          <div>
            <div className="kicker">Your space · How I sound</div>
            <h1>Different sides. Same you.</h1>
            <p>Give each side its own rhythm. What’s true about you—and what you won’t promise—stays the same.</p>
          </div>
          <span className="creatorHomeBadge">Your voice, your way</span>
        </div>
        <div className="studioLinks"><Link href="/creator/canon">What my Twin knows about me</Link><span aria-current="page">How it sounds like me</span></div>
        <p className="creatorSafetyNote canonSafety">Sign in with a linked Creator account to manage these settings.</p>
        {error && <p className="canonFeedback canonError" role="alert">{error} {personas === null && <button type="button" onClick={() => void load()}>Try again</button>}</p>}
        {notice && <p className="canonFeedback" role="status">{notice}</p>}
        {!personas && !error && <p className="canonLoading" role="status">Gathering your sides…</p>}
        {personas?.length === 0 && (
          <section className="canonCard" role="status">
            <div className="canonHeading">
              <span>Conversation readiness</span>
              <h2>Persona setup is required.</h2>
              <p>
                At least one active Persona is needed before conversations can open. No Personas are configured
                for this Creator yet, so the first Persona must be provisioned before it can be edited here.
              </p>
            </div>
          </section>
        )}
        {personas && current && draft && (
          <>
            <div className="personaStudioTabs" role="group" aria-label="Choose a side to edit">
              {personas.map((persona) => (
                <button key={persona.key} type="button" className={selected === persona.key ? "selected" : ""}
                  aria-pressed={selected === persona.key} onClick={() => { setSelected(persona.key); setNotice(null); setError(null); }}>
                  <span>{persona.name}</span><small>{persona.active ? persona.tagline || "Your words, your rhythm." : "Paused for subscribers"}</small>
                </button>
              ))}
            </div>
            <div className="personaStudioGrid">
              <section className="canonCard" aria-labelledby="persona-edit-title">
                <div className="canonHeading"><span>Your expression</span><h2 id="persona-edit-title">Make this side yours.</h2><p>These settings guide the feeling of a reply, never the facts behind it.</p></div>
                <div className="personaStudioFields">
                  <label htmlFor="persona-name">Name<input id="persona-name" maxLength={50} value={draft.name} disabled={busy} onChange={(event) => change("name", event.target.value)} /></label>
                  <label htmlFor="persona-tagline">A short line about this side<input id="persona-tagline" maxLength={140} value={draft.tagline} disabled={busy} onChange={(event) => change("tagline", event.target.value)} /></label>
                  <label htmlFor="persona-description">How this side comes across<textarea id="persona-description" maxLength={400} value={draft.description} disabled={busy} onChange={(event) => change("description", event.target.value)} /></label>
                </div>
                <div className="personaSliders">
                  {traits.map((trait) => (
                    <label key={trait.key} htmlFor={`persona-${trait.key}`}>
                      <span><strong>{trait.title}</strong><small>{trait.explanation}</small></span>
                      <input id={`persona-${trait.key}`} type="range" min={0} max={100} value={draft[trait.key]} disabled={busy}
                        aria-valuetext={`${draft[trait.key]} out of 100`} onChange={(event) => change(trait.key, Number(event.target.value))} />
                    </label>
                  ))}
                </div>
                <div className="personaStudioBottom">
                  <fieldset><legend>Emoji</legend><div className="personaEmojiChoices">
                    {(["low", "medium", "high"] as const).map((level) => (
                      <label key={level}><input type="radio" name="emoji-level" value={level} checked={draft.emojiLevel === level} disabled={busy} onChange={() => change("emojiLevel", level)} />{level.charAt(0).toUpperCase() + level.slice(1)}</label>
                    ))}
                  </div></fieldset>
                  <label className="personaActive"><input type="checkbox" checked={draft.active} disabled={busy} onChange={(event) => change("active", event.target.checked)} />Available in conversations</label>
                </div>
                <div className="canonActions"><button type="button" className="creatorReplyButton" disabled={busy || !changed || !draft.name.trim()} onClick={() => void save()}>Save this side</button><span>{changed ? "Unsaved changes" : "Saved"}</span></div>
              </section>
              <aside className="canonCard personaExample" aria-label="Expression example">
                <div className="canonHeading"><span>A little glimpse</span><h2>Same meaning, different mood.</h2><p>This is a fixed example of expression, not an exact future reply.</p></div>
                <div className="personaExampleChat"><div className="personaExampleSubscriber">I miss you.</div><div className="personaExampleReply">{example(draft)}</div></div>
                <p>Your Twin keeps the same story and boundaries whichever side is showing.</p>
              </aside>
            </div>
          </>
        )}
      </main>
      <Footer />
    </>
  );
}