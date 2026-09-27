"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import CreatorStudioNavigation from "@/components/creator-platform/CreatorStudioNavigation";

type Category = "stable_fact" | "like" | "dislike" | "value" | "boundary";
type CanonItem = {
  id: string;
  category: Category;
  content: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
};
type Profile = { displayName: string; bio: string };

const sections: { category: Category; title: string; description: string; placeholder: string }[] = [
  { category: "stable_fact", title: "What stays true about me", description: "The details your Twin should keep consistent.", placeholder: "A detail that should always remain true…" },
  { category: "like", title: "Things I like", description: "The little things you genuinely enjoy.", placeholder: "Something you enjoy…" },
  { category: "dislike", title: "Things I don’t like", description: "Preferences your Twin shouldn’t guess about.", placeholder: "Something you don’t enjoy…" },
  { category: "value", title: "What matters to me", description: "The principles behind how you show up.", placeholder: "Something important to you…" },
  { category: "boundary", title: "Things my Twin must never decide for me", description: "Decisions and promises that are yours alone.", placeholder: "A decision that should stay yours…" },
];

export default function CanonStudioPage() {
  const [profile, setProfile] = useState<Profile>({ displayName: "", bio: "" });
  const [savedProfile, setSavedProfile] = useState<Profile | null>(null);
  const [items, setItems] = useState<CanonItem[] | null>(null);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [newText, setNewText] = useState<Partial<Record<Category, string>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const addRequestIds = useRef<Partial<Record<Category, string>>>({});

  const loadCanon = useCallback(async () => {
    setError(null);
    try {
      const response = await fetch("/api/creator/canon", { cache: "no-store" });
      if (!response.ok) throw new Error(response.status === 404
        ? "This studio is available in the development prototype only."
        : "Your details could not be loaded. Please try again.");
      const data = await response.json() as { profile?: Profile; items?: CanonItem[] };
      if (!data.profile || typeof data.profile.displayName !== "string" ||
          typeof data.profile.bio !== "string" || !Array.isArray(data.items) ||
          !data.items.every((item) => typeof item.id === "string" &&
            typeof item.content === "string" && typeof item.active === "boolean" &&
            sections.some((section) => section.category === item.category))) {
        throw new Error("Your details could not be loaded. Please try again.");
      }
      setProfile(data.profile);
      setSavedProfile(data.profile);
      setItems(data.items);
      setEdits(Object.fromEntries(data.items.map((item) => [item.id, item.content])));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Your details could not be loaded.");
    }
  }, []);

  useEffect(() => { void loadCanon(); }, [loadCanon]);

  async function saveProfile() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/creator/canon", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile),
      });
      if (!response.ok) throw new Error("Your introduction could not be saved.");
      const data = await response.json() as { profile?: Profile };
      if (!data.profile || typeof data.profile.displayName !== "string" ||
          typeof data.profile.bio !== "string") throw new Error("Could not confirm your changes.");
      setProfile(data.profile);
      setSavedProfile(data.profile);
      setNotice("Your introduction was saved.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save your introduction.");
    } finally {
      setBusy(false);
    }
  }

  async function addItem(category: Category) {
    const content = newText[category]?.trim();
    if (!content || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch("/api/creator/canon", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: addRequestIds.current[category] ??= crypto.randomUUID(), category, content }),
      });
      if (!response.ok) throw new Error("This detail could not be added.");
      const data = await response.json() as { item?: CanonItem };
      if (!data.item || typeof data.item.id !== "string") throw new Error("Could not confirm your new detail.");
      setItems((current) => [...(current ?? []), data.item!]);
      setEdits((current) => ({ ...current, [data.item!.id]: data.item!.content }));
      setNewText((current) => ({ ...current, [category]: "" }));
      delete addRequestIds.current[category];
      setNotice("Your Twin’s understanding was updated.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not add this detail.");
    } finally {
      setBusy(false);
    }
  }

  async function updateItem(item: CanonItem, content: string, active: boolean) {
    if (!content.trim() || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(`/api/creator/canon/${item.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, active }),
      });
      if (!response.ok) throw new Error("This detail could not be saved.");
      const data = await response.json() as { item?: CanonItem };
      if (!data.item || data.item.id !== item.id || typeof data.item.content !== "string" ||
          typeof data.item.active !== "boolean") throw new Error("Could not confirm your changes.");
      setItems((current) => current?.map((entry) => entry.id === item.id ? data.item! : entry) ?? null);
      setEdits((current) => ({ ...current, [item.id]: data.item!.content }));
      setNotice(active ? "This detail is saved and active." : "This detail is paused. You can restore it anytime.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save this detail.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Nav />
      <main className="container canonPage">
        <CreatorStudioNavigation />
        <Link href="/creator/dashboard" className="backLink">← Back to your space</Link>
        <div className="canonHero">
          <div>
            <div className="kicker">Your space · My Twin</div>
            <h1>Make it unmistakably you.</h1>
            <p>Teach your Twin what should always remain true. Your words shape how it speaks, but your boundaries stay yours.</p>
          </div>
          <span className="creatorHomeBadge">Your story, in your words</span>
        </div>
        <div className="studioLinks"><span aria-current="page">What my Twin knows about me</span><Link href="/creator/personas">How it sounds like me</Link></div>
        <p className="creatorSafetyNote canonSafety">Sign in with a linked Creator account to manage these details.</p>
        {error && <p className="canonFeedback canonError" role="alert">{error} {items === null && <button type="button" onClick={() => void loadCanon()}>Try again</button>}</p>}
        {notice && <p className="canonFeedback" role="status">{notice}</p>}
        {items === null && !error && <p className="canonLoading" role="status">Gathering your details…</p>}
        {items !== null && (
          <>
            <section className="canonCard canonAbout" aria-labelledby="canon-about-title">
              <div className="canonHeading"><span>01 · About me</span><h2 id="canon-about-title">Start with your own words.</h2><p>A name and a short introduction help your Twin stay grounded in who you are.</p></div>
              <div className="canonProfileFields">
                <label>Display name<input value={profile.displayName} maxLength={80} disabled={busy} onChange={(event) => setProfile((current) => ({ ...current, displayName: event.target.value }))} /></label>
                <label>A little about you<textarea value={profile.bio} maxLength={500} disabled={busy} onChange={(event) => setProfile((current) => ({ ...current, bio: event.target.value }))} placeholder="Describe yourself in your own words…" /></label>
              </div>
              <div className="canonActions"><button type="button" className="creatorReplyButton" onClick={() => void saveProfile()} disabled={busy || !profile.displayName.trim() || (savedProfile?.displayName === profile.displayName && savedProfile?.bio === profile.bio)}>Save introduction</button><span>{savedProfile?.displayName === profile.displayName && savedProfile?.bio === profile.bio ? "Saved" : "Unsaved changes"}</span></div>
            </section>
            <div className="canonSections">
              {sections.map((section, index) => {
                const sectionItems = items.filter((item) => item.category === section.category);
                return (
                  <section className="canonCard" key={section.category} aria-labelledby={`canon-${section.category}`}>
                    <div className="canonHeading"><span>{String(index + 2).padStart(2, "0")} · Your words</span><h2 id={`canon-${section.category}`}>{section.title}</h2><p>{section.description}</p></div>
                    {sectionItems.length === 0 && <p className="canonEmpty">Nothing here yet. Add a detail when you’re ready.</p>}
                    <div className="canonItems">
                      {sectionItems.map((item) => (
                        <div className={`canonItem ${item.active ? "" : "canonItemPaused"}`} key={item.id}>
                          <label htmlFor={`canon-item-${item.id}`}>{item.active ? "Your detail" : "Paused detail"}</label>
                          <textarea id={`canon-item-${item.id}`} value={edits[item.id] ?? item.content} maxLength={300} disabled={busy || !item.active} onChange={(event) => setEdits((current) => ({ ...current, [item.id]: event.target.value }))} />
                          <div className="canonActions">
                            {item.active && <button type="button" className="creatorReplyButton" disabled={busy || !edits[item.id]?.trim() || edits[item.id]?.trim() === item.content} onClick={() => void updateItem(item, edits[item.id], true)}>Save change</button>}
                            <button type="button" className="canonQuietButton" disabled={busy} onClick={() => void updateItem(item, item.content, !item.active)}>{item.active ? "Pause detail" : "Restore detail"}</button>
                            <span>{item.active ? edits[item.id]?.trim() === item.content ? "Saved" : "Unsaved changes" : "Not used by your Twin"}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="canonAdd">
                      <label htmlFor={`canon-add-${section.category}`}>Add something new</label>
                      <div><input id={`canon-add-${section.category}`} placeholder={section.placeholder} value={newText[section.category] ?? ""} maxLength={300} disabled={busy} onChange={(event) => { delete addRequestIds.current[section.category]; setNewText((current) => ({ ...current, [section.category]: event.target.value })); }} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void addItem(section.category); } }} /><button type="button" className="creatorReplyButton" disabled={busy || !newText[section.category]?.trim()} onClick={() => void addItem(section.category)}>Add</button></div>
                    </div>
                  </section>
                );
              })}
            </div>
            <p className="canonFootnote">Your Twin can adapt its tone. It cannot turn a preference into a promise, or make a decision that belongs to you.</p>
          </>
        )}
      </main>
      <Footer />
    </>
  );
}