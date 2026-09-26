"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import styles from "./platform.module.css";

type CreatorProfile = { creatorId: string; displayName: string; slug: string; bio: string; shortLine: string; presenceLine: string; heroMediaReference: string | null };
type Content = { id: string; mediaType: "PHOTO" | "VIDEO"; caption: string; teaser: string; visibility: string; locked: boolean; mediaReference?: string };
type ProfileResponse = {
  profile: CreatorProfile;
  treat: null | { monthlyPriceCents: number; currency: string; invitationCopy: string; ctaCopy: string };
  content: Content[]; entitled: boolean; developmentPreview: boolean;
};

export default function CreatorPublicProfile({ slug }: { slug: string }) {
  const [data, setData] = useState<ProfileResponse | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  async function load() {
    const response = await fetch(`/api/creator-platform/public/${encodeURIComponent(slug)}`, { cache: "no-store" });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Creator profile not found.");
    setData(payload);
  }
  useEffect(() => { void load().catch((reason) => setError(reason instanceof Error ? reason.message : "Profile unavailable.")); }, [slug]);
  async function action(path: string, payload: object, next?: boolean) {
    setBusy(path); setError(""); setNotice("");
    try {
      const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const result = await response.json();
      if (!response.ok) {
        if (response.status === 401) {
          window.location.href = `/sign-in?redirect_url=${encodeURIComponent(`/c/${slug}`)}`;
          return;
        }
        throw new Error(result.error || "Action could not be completed.");
      }
      if (result.developmentPreview) setNotice("Development preview account only. No payment was processed.");
      else setNotice(next ? "Opening your conversation…" : "Mock Gift recorded. No payment was processed.");
      await load();
      if (next && !result.developmentPreview) window.location.href = `/chat/${slug}`;
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Action could not be completed."); }
    finally { setBusy(""); }
  }
  if (error && !data) return <section className={styles.panel}><p className={styles.error}>{error}</p><Link className="button secondary" href="/discover">Back to Discover</Link></section>;
  if (!data) return <div className={styles.panel}>Loading Creator profile…</div>;
  const { profile, treat, content, entitled } = data;
  const price = treat ? new Intl.NumberFormat("en-US", { style: "currency", currency: treat.currency }).format(treat.monthlyPriceCents / 100) : "";
  return <div className={styles.stack}>
    <section className={styles.profileHero} style={profile.heroMediaReference ? { backgroundImage: `linear-gradient(0deg,rgba(48,36,52,.55),transparent),url("${profile.heroMediaReference}")` } : undefined}>
      <div><div className="kicker">{profile.presenceLine}</div><h2>{profile.displayName}</h2><p>{profile.shortLine}</p></div>
    </section>
    <section className={styles.panel}><h2>A little about me</h2><p>{profile.bio || profile.shortLine}</p><p className={styles.muted}>{profile.presenceLine}</p></section>
    <section className={styles.panel}>
      <div className={styles.actions}><div><div className="kicker">Talk to me</div><p>Start a conversation with {profile.displayName}.</p></div>
        <button className="button secondary" disabled={Boolean(busy)} onClick={() => void action("/api/creator-platform/relationship", { slug }, true)}>Talk to me</button>
      </div>
      {data.developmentPreview && <p className={styles.muted}>Development subscriber preview is separate from a linked Subscriber account; existing conversation tools require a verified account link.</p>}
    </section>
    <section className={styles.panel}><div className="kicker">A little bit of me</div><h2>What I’ve shared</h2>
      {content.length === 0 ? <div className={styles.empty}>No published media yet.</div> : <div className={styles.contentGrid}>{content.map((item) =>
        <article className={styles.contentCard} key={item.id}>
          {item.locked ? <>
            <div className={styles.lockedVisual} aria-hidden="true"><span>Private content preview</span></div>
            <div className={styles.lockedOverlay}><strong>For subscribers</strong><span>{item.teaser || item.caption || "A more private moment from this Creator."}</span></div>
          </> :
            item.mediaType === "PHOTO" ? <img src={item.mediaReference} alt={item.caption || "Creator photo"} /> :
              <div className={styles.teaser}><strong>Video</strong><p>{item.caption}</p><span className={styles.muted}>Video playback is not part of this prototype.</span></div>}
          <div className={styles.contentCaption}>{item.caption || item.teaser}</div>
        </article>)}</div>}
    </section>
    {treat && !entitled && <section className={styles.treat}>
      <div><div className="kicker">Creator Treat</div><h2>A little more of me</h2><p>{treat.invitationCopy || "Keep the conversation going and get access to a more private side of my world."}</p><p className={styles.muted}>Mock subscription only. No real payment is processed.</p></div>
      <div><div className={styles.treatPrice}>{price} / month</div><button className="button primary" disabled={Boolean(busy)} onClick={() => void action("/api/creator-platform/subscribe", { slug })}>{busy ? "Saving…" : treat.ctaCopy || "Join this Creator relationship"}</button></div>
    </section>}
    {entitled && <section className={styles.panel}><div className="kicker">Your relationship home</div><h2>Continue our conversation</h2><p>Your access belongs to your account and this Creator. It does not change relationship sentiment.</p>
      <div className={styles.actions}><button className="button primary" disabled={Boolean(busy)} onClick={() => void action("/api/creator-platform/relationship", { slug }, true)}>Continue our conversation</button>
        <button className="button secondary" disabled={Boolean(busy)} onClick={() => void action("/api/creator-platform/gift", { slug, giftType: "COFFEE" })}>Send a mock Coffee Gift · $5</button>
        <button className="button secondary" disabled={Boolean(busy)} onClick={() => void action("/api/creator-platform/gift", { slug, giftType: "FLOWERS" })}>Send mock Flowers · $10</button>
      </div>
    </section>}
    {error && <p className={styles.error} role="alert">{error}</p>}{notice && <p className={styles.notice} role="status">{notice}</p>}
  </div>;
}