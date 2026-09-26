"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import styles from "./platform.module.css";

type CreatorCard = { displayName: string; slug: string; shortLine: string; presenceLine: string; heroMediaReference: string | null };

export default function CreatorDiscovery() {
  const [creators, setCreators] = useState<CreatorCard[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    void fetch("/api/creator-platform/discover", { cache: "no-store" })
      .then(async (response) => { const data = await response.json(); if (!response.ok) throw new Error(data.error); setCreators(data.creators); })
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Discovery is unavailable."))
      .finally(() => setLoading(false));
  }, []);
  if (loading) return <div className={styles.panel}>Finding Creators…</div>;
  if (error) return <div className={styles.panel}><p className={styles.error}>{error}</p></div>;
  if (!creators.length) return <div className={styles.panel}><div className={styles.empty}>No Creators have published a profile yet.</div></div>;
  return <div className={styles.cards}>{creators.map((creator) => <article className={styles.panel} key={creator.slug}>
    <div className={styles.profileHero} style={creator.heroMediaReference ? { backgroundImage: `linear-gradient(0deg,rgba(48,36,52,.52),transparent),url("${creator.heroMediaReference}")` } : undefined}>
      <h2>{creator.displayName}</h2>
    </div>
    <p>{creator.shortLine}</p><p className={styles.muted}>{creator.presenceLine}</p>
    <Link className="button primary" href={`/c/${creator.slug}`}>Open profile</Link>
  </article>)}</div>;
}