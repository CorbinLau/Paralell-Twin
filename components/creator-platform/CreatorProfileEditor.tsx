"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import styles from "./platform.module.css";

type Profile = {
  creatorId: string; displayName: string; slug: string; bio: string; shortLine: string;
  presenceLine: string; heroMediaReference: string | null; publicationStatus: "DRAFT" | "PUBLISHED";
};

type Readiness = { hasActivePersona: boolean; conversationReady: boolean };

const emptyProfile: Profile = {
  creatorId: "", displayName: "", slug: "", bio: "", shortLine: "",
  presenceLine: "Here, when I can be.", heroMediaReference: null, publicationStatus: "DRAFT",
};

const sampleArtwork = [
  { label: "Warm sample artwork", reference: "/demo-media/review-public-sample.svg" },
  { label: "Lavender sample artwork", reference: "/demo-media/review-subscriber-sample.svg" },
];
const personalityIdeas = [
  "A little curious, usually looking for a small adventure.",
  "Good stories, slow mornings, and a coffee that’s gone cold.",
  "Here for the tiny details and the people who remember them.",
];
const presenceIdeas = [
  "Here, when I can be.",
  "Usually around when the day slows down.",
  "A little time for a good conversation.",
];

export default function CreatorProfileEditor() {
  const [profile, setProfile] = useState<Profile>(emptyProfile);
  const [loading, setLoading] = useState(true);
  const [readiness, setReadiness] = useState<Readiness | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [personalityIdeaIndex, setPersonalityIdeaIndex] = useState(0);
  const [presenceIdeaIndex, setPresenceIdeaIndex] = useState(0);
  useEffect(() => {
    void fetch("/api/creator-platform/profile", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json() as {
          profile?: Profile; readiness?: Readiness; error?: string;
        };
        if (!response.ok) throw new Error(data.error || "Creator access is not linked to this account.");
        if (!data.profile || !data.readiness ||
            typeof data.readiness.hasActivePersona !== "boolean" ||
            typeof data.readiness.conversationReady !== "boolean") {
          throw new Error("Creator profile readiness is unavailable.");
        }
        setProfile({ ...emptyProfile, ...data.profile });
        setReadiness(data.readiness);
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Profile unavailable."))
      .finally(() => setLoading(false));
  }, []);
  function update<K extends keyof Profile>(key: K, value: Profile[K]) {
    setProfile((current) => ({ ...current, [key]: value }));
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setSaving(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/creator-platform/profile", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Profile could not be saved.");
      setNotice(profile.publicationStatus === "PUBLISHED" ? "Your profile is published." : "Your draft is saved.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Profile could not be saved."); }
    finally { setSaving(false); }
  }
  if (loading) return <div className={styles.panel}>Loading your profile…</div>;
  if (error && !profile.creatorId) return <div className={styles.panel}><p className={styles.error}>{error}</p><p className={styles.muted}>Creator access is enabled after an operator verifies and links your account.</p><Link className="button secondary" href="/creator/apply">Apply to become a Creator</Link></div>;
  return <section className={styles.panel}>
    <form className={styles.form} onSubmit={save}>
      <div className={styles.twoCol}>
        <label>Display name<input required maxLength={120} value={profile.displayName} onChange={(e) => update("displayName", e.target.value)} /></label>
        <label>Profile address<input required maxLength={80} value={profile.slug} onChange={(e) => update("slug", e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))} /><span className={styles.muted}>jume.example/c/{profile.slug || "your-name"}</span></label>
      </div>
        <fieldset className={styles.photoPicker}>
          <legend>Choose a profile image</legend>
          <p className={styles.muted}>These are sample artworks, not photographs. Secure photo upload is not available in this prototype.</p>
          <div className={styles.mediaChoiceGrid}>
            {profile.heroMediaReference && !sampleArtwork.some((sample) => sample.reference === profile.heroMediaReference) && (
              <button
                type="button"
                className={`${styles.mediaChoice} ${styles.selectedChoice}`}
                aria-pressed="true"
                onClick={() => update("heroMediaReference", profile.heroMediaReference)}
              >
                <img src={profile.heroMediaReference} alt="" />
                <span>Keep current image</span>
              </button>
            )}
            {sampleArtwork.map((sample) => (
              <button
                type="button"
                className={`${styles.mediaChoice} ${profile.heroMediaReference === sample.reference ? styles.selectedChoice : ""}`}
                aria-pressed={profile.heroMediaReference === sample.reference}
                key={sample.reference}
                onClick={() => update("heroMediaReference", sample.reference)}
              >
                <img src={sample.reference} alt="" />
                <span>{sample.label}</span>
              </button>
            ))}
            <button
              type="button"
              className={`${styles.mediaChoice} ${profile.heroMediaReference === null ? styles.selectedChoice : ""}`}
              aria-pressed={profile.heroMediaReference === null}
              onClick={() => update("heroMediaReference", null)}
            >
              <span className={styles.noPhoto}>No image</span>
              <span>Remove image</span>
            </button>
          </div>
        </fieldset>
      <label>A little about you<textarea maxLength={3000} value={profile.bio} onChange={(e) => update("bio", e.target.value)} placeholder="What would you like someone to know about you?" /></label>
        <label>Your personality in a line<input maxLength={180} value={profile.shortLine} onChange={(e) => update("shortLine", e.target.value)} placeholder="A warm, curious line that sounds like you" /></label>
        <div className={styles.ideaCard}>
          <div className={styles.muted}>Example starting point · not generated from your profile</div>
          <p>{personalityIdeas[personalityIdeaIndex]}</p>
          <div className={styles.actions}>
            <button className="button secondary" type="button" onClick={() => update("shortLine", personalityIdeas[personalityIdeaIndex])}>Use this line</button>
            <button className="button secondary" type="button" onClick={() => setPersonalityIdeaIndex((index) => (index + 1) % personalityIdeas.length)}>Another idea</button>
          </div>
        </div>
        <label>Profile status line<input maxLength={180} value={profile.presenceLine} onChange={(e) => update("presenceLine", e.target.value)} /></label>
        <div className={styles.ideaCard}>
          <div className={styles.muted}>Example starting point · not generated from your profile</div>
          <p>{presenceIdeas[presenceIdeaIndex]}</p>
          <div className={styles.actions}>
            <button className="button secondary" type="button" onClick={() => update("presenceLine", presenceIdeas[presenceIdeaIndex])}>Use this line</button>
            <button className="button secondary" type="button" onClick={() => setPresenceIdeaIndex((index) => (index + 1) % presenceIdeas.length)}>Another idea</button>
          </div>
        </div>
        <label>Show your profile to<select value={profile.publicationStatus} onChange={(e) => update("publicationStatus", e.target.value as Profile["publicationStatus"])}>
          <option value="DRAFT">Only me — keep it as a draft</option>
          <option value="PUBLISHED" disabled={!readiness?.hasActivePersona && profile.publicationStatus !== "PUBLISHED"}>
            Everyone in Discover
          </option>
      </select></label>
      {readiness && !readiness.hasActivePersona && (
        <p className={styles.notice} role="status">
          Persona setup is required before conversations can open. Set up or activate at least one Persona in{" "}
          <Link href="/creator/personas">Persona settings</Link>.
        </p>
      )}
      {error && <p className={styles.error} role="alert">{error}</p>}
      <p className={styles.notice} role="status">{notice}</p>
      <div className={styles.actions}>
        <button className="button primary" type="submit" disabled={saving}>{saving ? "Saving…" : "Save profile"}</button>
        <Link className="button secondary" href="/creator/preview">Preview profile</Link>
      </div>
    </form>
  </section>;
}