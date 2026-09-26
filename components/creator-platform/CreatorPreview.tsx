"use client";

import { useEffect, useState } from "react";
import styles from "./platform.module.css";

type PreviewData = {
  profile: { displayName: string; slug: string; bio: string; shortLine: string; presenceLine: string; heroMediaReference: string | null; publicationStatus: string };
  treat: null | { monthlyPriceCents: number; currency: string; invitationCopy: string; ctaCopy: string; active: boolean };
  content: Array<{ id: string; mediaType: "PHOTO" | "VIDEO"; mediaReference: string; caption: string; teaser: string; visibility: string; publicationState: string }>;
};
const friendly = (visibility: string) => ({
  PUBLIC: "Public", SUBSCRIBER: "Subscribers", APP_ELIGIBLE: "App-eligible",
  SPECIFIC_RELATIONSHIP: "Specific relationship", HUMAN_ONLY: "Only me",
}[visibility] ?? visibility);

export default function CreatorPreview() {
  const [data, setData] = useState<PreviewData | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    void fetch("/api/creator-platform/preview", { cache: "no-store" })
      .then(async (response) => { const result = await response.json(); if (!response.ok) throw new Error(result.error || "Preview unavailable."); setData(result); })
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Preview unavailable."));
  }, []);
  if (error) return <section className={styles.panel}><p className={styles.error}>{error}</p></section>;
  if (!data) return <div className={styles.panel}>Loading your preview…</div>;
  const { profile, content, treat } = data;
  return <div className={styles.stack}>
    <aside className={styles.panel}><strong>Private preview</strong><p className={styles.muted}>Only you can see this preview. A draft profile stays out of Discover. Publishing the profile does not change each item’s separate visibility.</p></aside>
    <section className={styles.profileHero} style={profile.heroMediaReference ? { backgroundImage: `linear-gradient(0deg,rgba(48,36,52,.55),transparent),url("${profile.heroMediaReference}")` } : undefined}>
      <div><div className="kicker">{profile.presenceLine}</div><h2>{profile.displayName || "Your name"}</h2><p>{profile.shortLine}</p></div>
    </section>
    <section className={styles.panel}><h2>A little about me</h2><p>{profile.bio || "Your bio will appear here."}</p></section>
    <section className={styles.panel}><h2>A little more of me</h2>
      {!content.length ? <div className={styles.empty}>Add content in your library to preview it here.</div> :
        <div className={styles.contentGrid}>{content.map((item) => <article className={styles.contentCard} key={item.id}>
          {item.mediaType === "PHOTO" ? <img src={item.mediaReference} alt={item.caption || "Creator photo"} /> :
            <div className={styles.teaser}><strong>Video placeholder</strong><p>{item.caption}</p></div>}
          <div className={styles.contentCaption}><div>{item.caption}</div><div className={styles.pills}><span>{friendly(item.visibility)}</span><span>{item.publicationState}</span></div></div>
        </article>)}</div>}
    </section>
    {treat?.active && <section className={styles.treat}><div><div className="kicker">Creator Treat</div><p>{treat.invitationCopy || "Your invitation copy will appear here."}</p><span className={styles.muted}>Mock only · no payment</span></div><strong className={styles.treatPrice}>${(treat.monthlyPriceCents / 100).toFixed(2)} / month</strong></section>}
  </div>;
}