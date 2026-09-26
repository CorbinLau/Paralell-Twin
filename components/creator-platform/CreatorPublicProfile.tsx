"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import CanonicalRelationshipProfile, {
  type RelationshipProfileActions,
} from "@/components/relationship-profile/CanonicalRelationshipProfile";
import { isCreatorGiftType } from "@/lib/creatorGifts";
import {
  mapCreatorPublicProfile,
  type CreatorPublicProfilePayload,
  type RelationshipProfileViewModel,
} from "@/lib/relationshipProfile";
import styles from "./platform.module.css";

export default function CreatorPublicProfile({ slug }: { slug: string }) {
  const [model, setModel] = useState<RelationshipProfileViewModel | null>(null);
  const [error, setError] = useState("");

  async function load() {
    const response = await fetch(`/api/creator-platform/public/${encodeURIComponent(slug)}`, { cache: "no-store" });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Creator profile not found.");
    setModel(mapCreatorPublicProfile(payload as CreatorPublicProfilePayload));
  }

  useEffect(() => {
    setModel(null);
    setError("");
    void load().catch((reason) => setError(reason instanceof Error ? reason.message : "Profile unavailable."));
    // The route component is keyed by slug navigation and reloads its profile here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  async function action(path: string, payload: object, next = false): Promise<string> {
    setError("");
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = await response.json();
    if (!response.ok) {
      if (response.status === 401) {
        window.location.href = `/sign-in?redirect_url=${encodeURIComponent(`/c/${slug}`)}`;
        return "Taking you to sign in…";
      }
      throw new Error(result.error || "Action could not be completed.");
    }
    if (result.developmentPreview) {
      return "Development preview only. No payment was processed; existing conversation tools require a verified account link.";
    }
    await load();
    if (next) {
      window.location.href = `/chat/${slug}`;
      return "Opening your conversation…";
    }
    return result.noRealPayment
      ? "Mock Gift recorded. No payment was processed."
      : "Your Creator relationship is ready.";
  }

  if (error && !model) {
    return (
      <section className={styles.panel}>
        <p className={styles.error} role="alert">{error}</p>
        <Link className="button secondary" href="/discover">Back to Discover</Link>
      </section>
    );
  }
  if (!model) return <div className={styles.panel}>Loading Creator profile…</div>;

  const actions: RelationshipProfileActions = {
    startRelationship: () => action("/api/creator-platform/relationship", { slug }, true),
    subscribe: () => action("/api/creator-platform/subscribe", { slug }),
    continueConversation: () => action("/api/creator-platform/relationship", { slug }, true),
    sendGift: (giftId) => {
      if (!isCreatorGiftType(giftId)) throw new Error("That Gift is not available.");
      return action("/api/creator-platform/gift", { slug, giftType: giftId });
    },
  };

  return <CanonicalRelationshipProfile model={model} actions={actions} />;
}