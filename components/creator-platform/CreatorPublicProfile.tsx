"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import CanonicalRelationshipProfile, {
  type RelationshipProfileActions,
} from "@/components/relationship-profile/CanonicalRelationshipProfile";
import {
  mapCreatorPublicProfile,
  type CreatorPublicProfilePayload,
  type RelationshipProfileViewModel,
} from "@/lib/relationshipProfile";
import {
  clearCreatorGiftIdempotencyKey,
  creatorGiftClientIntentKey,
  retainCreatorGiftIdempotencyKey,
} from "@/lib/creatorGiftIdempotency";
import styles from "./platform.module.css";

export default function CreatorPublicProfile({ slug, campaignSlug }: { slug: string; campaignSlug?: string }) {
  const router = useRouter();
  const [model, setModel] = useState<RelationshipProfileViewModel | null>(null);
  const [error, setError] = useState("");
  const pendingGiftKeys = useRef(new Map<string, string>());

  async function warmConversationNavigation() {
    if (process.env.NODE_ENV !== "development") return;

    const chatPath = `/chat/${encodeURIComponent(slug)}`;
    router.prefetch(chatPath);
    const [relationshipRoute, chatPage] = await Promise.all([
      fetch("/api/creator-platform/relationship", { cache: "no-store" }),
      fetch(chatPath, { cache: "no-store" }),
    ]);

    if (relationshipRoute.status !== 204) {
      throw new Error("Conversation actions could not be prepared.");
    }
    if (!chatPage.ok) {
      throw new Error("The conversation page could not be prepared.");
    }
  }

  async function load() {
    const campaignQuery = campaignSlug ? `?campaign=${encodeURIComponent(campaignSlug)}` : "";
    const response = await fetch(`/api/creator-platform/public/${encodeURIComponent(slug)}${campaignQuery}`, { cache: "no-store" });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || "Creator profile not found.");
    setModel(mapCreatorPublicProfile(payload as CreatorPublicProfilePayload));
  }

  useEffect(() => {
    let cancelled = false;
    setModel(null);
    setError("");
    void (async () => {
      try {
        await warmConversationNavigation();
        const campaignQuery = campaignSlug ? `?campaign=${encodeURIComponent(campaignSlug)}` : "";
        const response = await fetch(
          `/api/creator-platform/public/${encodeURIComponent(slug)}${campaignQuery}`,
          { cache: "no-store" },
        );
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Creator profile not found.");
        if (!cancelled) setModel(mapCreatorPublicProfile(payload as CreatorPublicProfilePayload));
      } catch (reason) {
        if (!cancelled) {
          setError(reason instanceof Error ? reason.message : "Profile unavailable.");
        }
      }
    })();
    return () => { cancelled = true; };
    // The route component is keyed by slug navigation and reloads its profile here.
  }, [slug, campaignSlug, router]);

  async function action(
    path: string,
    payload: object,
    next = false,
    onConfirmedSuccess?: () => void,
  ): Promise<string> {
    setError("");
    const response = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = await response.json();
    if (!response.ok) {
      if (response.status === 401) {
        const campaignQuery = campaignSlug ? `?campaign=${encodeURIComponent(campaignSlug)}` : "";
        window.location.href = `/sign-in?redirect_url=${encodeURIComponent(`/c/${slug}${campaignQuery}`)}`;
        return "Taking you to sign in…";
      }
      throw new Error(result.error || "Action could not be completed.");
    }
    if (path === "/api/creator-platform/gift" &&
        (result.sent !== true || result.noRealPayment !== true)) {
      throw new Error("Gift result could not be confirmed.");
    }
    onConfirmedSuccess?.();
    if (result.developmentPreview) {
      return "Development preview only. No payment was processed; existing conversation tools require a verified account link.";
    }
    if (next) {
      window.location.href = `/chat/${slug}`;
      return "Opening your conversation…";
    }
    if (path !== "/api/creator-platform/gift") await load();
    if (result.sent && result.noRealPayment) return "Mock Gift recorded. No payment was processed.";
    if (result.noRealPayment) return "Mock subscription started. No payment was processed.";
    return "Your Creator relationship is ready.";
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
    subscribe: (promotionId) => action("/api/creator-platform/subscribe", {
      slug,
      promotionId: promotionId ?? null,
      campaignSlug: model?.campaignSlug ?? campaignSlug ?? null,
    }),
    continueConversation: () => action("/api/creator-platform/relationship", { slug }, true),
    sendGift: (giftId) => {
      if (!model.gifts.some((gift) => gift.id === giftId)) throw new Error("That Gift is not available.");
      const sourceSurface = model.relationship.relationshipStarted
        ? "relationship_home" as const
        : "creator_profile" as const;
      const intentKey = creatorGiftClientIntentKey({
        slug,
        giftId,
        sourceSurface,
        contextTag: null,
      });
      const idempotencyKey = retainCreatorGiftIdempotencyKey(
        pendingGiftKeys.current,
        intentKey,
        () => crypto.randomUUID(),
      );
      return action("/api/creator-platform/gift", {
        slug,
        giftId,
        sourceSurface,
        idempotencyKey,
      }, false, () => clearCreatorGiftIdempotencyKey(
        pendingGiftKeys.current,
        intentKey,
        idempotencyKey,
      ));
    },
  };

  return <CanonicalRelationshipProfile model={model} actions={actions} />;
}
