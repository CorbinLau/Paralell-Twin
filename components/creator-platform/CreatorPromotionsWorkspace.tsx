"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { formatRelationshipProfilePrice } from "@/lib/relationshipProfile";
import {
  evaluatePromotionAvailability,
  type CreatorTreatAvailability,
} from "@/lib/creatorPromotionAvailability";
import styles from "./platform.module.css";

type PromotionType = "FIRST_MONTH" | "COME_BACK";
type Promotion = {
  id: string;
  type: PromotionType;
  status: "ACTIVE" | "DISABLED";
  invitationCopy: string;
  ctaCopy: string;
  copyOrigin: "CREATOR_APPROVED_SUGGESTION" | "CREATOR_AUTHORED";
  promotionalPriceCents: number;
  normalMonthlyPriceCents: number;
  currency: string;
  startsAt: string;
  endsAt: string | null;
  redemptionLimit: number | null;
  redemptionsUsed: number;
};
type Campaign = {
  id: string;
  slug: string;
  label: string;
  sourceLabel: string;
  promotionId: string | null;
  promotionType?: string | null;
  promotionalPriceCents?: number | null;
  active: boolean;
  url: string | null;
  metrics: {
    visits: number;
    relationshipStarts: number;
    treatViews: number;
    promotionViews: number;
    mockSubscriptions: number;
    mockReactivations: number;
    gifts: number;
  };
};
type WorkspaceData = {
  regularTreat: CreatorTreatAvailability | null;
  promotions: Promotion[];
};

const copySuggestions: Record<PromotionType, string[]> = {
  FIRST_MONTH: ["still lurking? 😏", "come stay for a bit", "okay, I'll make it easy for you"],
  COME_BACK: ["round two?", "come hang out again", "your spot's still here"],
};

function toLocalInput(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function toIso(value: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function offerState(promotion: Promotion): string {
  if (promotion.status === "DISABLED") return "Paused";
  if (new Date(promotion.startsAt).getTime() > Date.now()) return "Scheduled";
  if (promotion.endsAt && new Date(promotion.endsAt).getTime() <= Date.now()) return "Ended";
  if (promotion.redemptionLimit !== null && promotion.redemptionsUsed >= promotion.redemptionLimit) return "Limit reached";
  return "Active";
}

export default function CreatorPromotionsWorkspace({ treatSaveVersion }: { treatSaveVersion: number }) {
  const [data, setData] = useState<WorkspaceData | null>(null);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [creatorPublished, setCreatorPublished] = useState(false);
  const [type, setType] = useState<PromotionType>("FIRST_MONTH");
  const [invitation, setInvitation] = useState("");
  const [cta, setCta] = useState("Stay a little closer");
  const [copyOrigin, setCopyOrigin] = useState<Promotion["copyOrigin"]>("CREATOR_AUTHORED");
  const [suggestionIndex, setSuggestionIndex] = useState(0);
  const [promoPrice, setPromoPrice] = useState("7.49");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [limit, setLimit] = useState("");
  const [active, setActive] = useState(true);
  const [campaignLabel, setCampaignLabel] = useState("");
  const [sourceLabel, setSourceLabel] = useState("Instagram");
  const [campaignPromotion, setCampaignPromotion] = useState("");
  const [loading, setLoading] = useState(true);
  const [savingOffer, setSavingOffer] = useState(false);
  const [savingCampaign, setSavingCampaign] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [copiedCampaign, setCopiedCampaign] = useState("");
  const refreshSequence = useRef(0);

  const suggestion = copySuggestions[type][suggestionIndex % copySuggestions[type].length];
  const normalPrice = data?.regularTreat?.monthlyPriceCents ?? 1499;
  const currency = data?.regularTreat?.currency ?? "USD";
  const previewPrice = Number.isFinite(Number(promoPrice))
    ? Math.max(0, Math.round(Number(promoPrice) * 100))
    : 0;
  const availablePromotions = useMemo(
    () => data?.promotions.filter((promotion) => (
      promotion.status === "ACTIVE" && ["Active", "Scheduled"].includes(offerState(promotion))
    )) ?? [],
    [data],
  );

  const refresh = useCallback(async () => {
    const requestSequence = ++refreshSequence.current;
    setError("");
    try {
      const [promotionResponse, campaignResponse] = await Promise.all([
        fetch("/api/creator-platform/promotions", { cache: "no-store" }),
        fetch("/api/creator-platform/campaigns", { cache: "no-store" }),
      ]);
      const [promotionData, campaignData] = await Promise.all([
        promotionResponse.json(),
        campaignResponse.json(),
      ]);
      if (!promotionResponse.ok) throw new Error(promotionData.error || "Offers are unavailable.");
      if (!campaignResponse.ok) throw new Error(campaignData.error || "Campaigns are unavailable.");
      if (requestSequence !== refreshSequence.current) return;
      setData(promotionData as WorkspaceData);
      const campaignsPayload = campaignData as { campaigns: Campaign[]; creatorPublished?: boolean };
      setCampaigns(campaignsPayload.campaigns);
      setCreatorPublished(campaignsPayload.creatorPublished === true);
    } catch (reason) {
      if (requestSequence === refreshSequence.current) {
        setError(reason instanceof Error ? reason.message : "Offers and campaigns are unavailable.");
      }
    } finally {
      if (requestSequence === refreshSequence.current) setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh, treatSaveVersion]);

  function chooseSuggestion() {
    setInvitation(suggestion);
    setCopyOrigin("CREATOR_APPROVED_SUGGESTION");
    setNotice("Suggested invitation selected. It will only be saved if you create this offer.");
    setError("");
  }

  function changeType(nextType: PromotionType) {
    setType(nextType);
    setInvitation("");
    setCta(nextType === "COME_BACK" ? "Come hang out again" : "Stay a little closer");
    setCopyOrigin("CREATOR_AUTHORED");
    setSuggestionIndex(0);
    setNotice("");
  }

  async function saveOffer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    const availability = evaluatePromotionAvailability(data?.regularTreat, previewPrice);
    if (!availability.available) {
      setError(availability.error);
      return;
    }
    setSavingOffer(true);
    try {
      const starts = toIso(startsAt);
      const ends = toIso(endsAt);
      if ((startsAt && !starts) || (endsAt && !ends)) throw new Error("Enter valid start and end dates.");
      if (starts && ends && new Date(ends).getTime() <= new Date(starts).getTime()) {
        throw new Error("The end date must be after the start date.");
      }
      const response = await fetch("/api/creator-platform/promotions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type,
          invitationCopy: invitation,
          ctaCopy: cta,
          copyOrigin,
          promotionalPriceCents: previewPrice,
          startsAt: starts,
          endsAt: ends,
          redemptionLimit: limit ? Number(limit) : null,
          active,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Offer could not be saved.");
      if (result.promotion) {
        const savedPromotion = result.promotion as Promotion;
        setData((current) => current ? {
          ...current,
          promotions: [
            savedPromotion,
            ...current.promotions.filter((promotion) => promotion.id !== savedPromotion.id),
          ],
        } : current);
      }
      setNotice("Your offer is saved. It is separate from your Creator Treat invitation.");
      setInvitation("");
      setLimit("");
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Offer could not be saved.");
    } finally {
      setSavingOffer(false);
    }
  }

  async function togglePromotion(promotion: Promotion) {
    setBusyId(promotion.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/creator-platform/promotions/${encodeURIComponent(promotion.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: promotion.status !== "ACTIVE" }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Offer status could not be changed.");
      setNotice(promotion.status === "ACTIVE" ? "Offer paused." : "Offer enabled.");
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Offer status could not be changed.");
    } finally {
      setBusyId("");
    }
  }

  async function createCampaign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingCampaign(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch("/api/creator-platform/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          label: campaignLabel,
          sourceLabel,
          promotionId: campaignPromotion || null,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Invite link could not be created.");
      setCampaignLabel("");
      setCampaignPromotion("");
      setNotice("Invite link created. Its results will reflect captured development events.");
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Invite link could not be created.");
    } finally {
      setSavingCampaign(false);
    }
  }

  async function toggleCampaign(campaign: Campaign) {
    setBusyId(campaign.id);
    setError("");
    setNotice("");
    try {
      const response = await fetch(`/api/creator-platform/campaigns/${encodeURIComponent(campaign.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: !campaign.active }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Invite link status could not be changed.");
      setNotice(campaign.active ? "Invite link paused. Its historical results remain available." : "Invite link enabled.");
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Invite link status could not be changed.");
    } finally {
      setBusyId("");
    }
  }

  async function copyCampaign(campaign: Campaign) {
    if (!campaign.url) {
      setError("Publish your Creator profile before sharing this invite link.");
      return;
    }
    const fullUrl = `${window.location.origin}${campaign.url}`;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedCampaign(campaign.id);
      window.setTimeout(() => setCopiedCampaign(""), 1800);
    } catch {
      setError("Your browser could not copy the link. Copy the URL shown below instead.");
    }
  }

  if (loading) return <div className={styles.panel}>Loading offers and campaigns…</div>;

  return (
    <div className={styles.stack}>
      <section className={styles.panel} aria-labelledby="creator-offers-heading">
        <p className="kicker">Creator Promotions</p>
        <h2 id="creator-offers-heading">Offers</h2>
        <p className={styles.muted}>
          Your Creator Treat is the invitation. An offer is the temporary price rule underneath it. Twin is included; this does not add another subscription tier.
        </p>
        {data?.regularTreat ? (
          <p className={styles.muted}>
            Regular relationship: <strong>{formatRelationshipProfilePrice(data.regularTreat.monthlyPriceCents, data.regularTreat.currency)}/month</strong>
            {!data.regularTreat.active && " · paused for new subscribers"}
          </p>
        ) : (
          <p className={styles.error}>Save your regular Creator Treat before creating a promotion.</p>
        )}
        <form className={styles.form} onSubmit={saveOffer}>
          <label>
            Offer type
            <select value={type} onChange={(event) => changeType(event.target.value as PromotionType)}>
              <option value="FIRST_MONTH">First Month — never-paid relationships</option>
              <option value="COME_BACK">Come Back — previously subscribed, now inactive</option>
            </select>
          </label>
          <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
            <legend>Invitation copy</legend>
            <p className={styles.muted}>Product-team suggestions are not learned from your identity or relationship data.</p>
            <blockquote>{suggestion}</blockquote>
            <div className={styles.actions}>
              <button type="button" className="button secondary" onClick={chooseSuggestion}>This one</button>
              <button type="button" className="button secondary" onClick={() => setSuggestionIndex((index) => (index + 1) % copySuggestions[type].length)}>Try another</button>
              <button type="button" className="button secondary" onClick={() => {
                setInvitation("");
                setCopyOrigin("CREATOR_AUTHORED");
                setNotice("");
              }}>Write my own</button>
            </div>
          </fieldset>
          <label>
            Offer invitation
            <textarea
              required
              maxLength={240}
              value={invitation}
              onChange={(event) => {
                setInvitation(event.target.value);
                setCopyOrigin("CREATOR_AUTHORED");
              }}
              placeholder="Choose a suggestion or write your own."
            />
          </label>
          <label>
            Button wording
            <input required maxLength={80} value={cta} onChange={(event) => setCta(event.target.value)} />
          </label>
          <label>
            {type === "COME_BACK" ? "First month back price (USD)" : "First month price (USD)"}
            <input
              type="number"
              min="1"
              max="999.99"
              step="0.01"
              required
              value={promoPrice}
              onChange={(event) => setPromoPrice(event.target.value)}
            />
          </label>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: "1rem" }}>
            <label>
              Starts at (optional)
              <input type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} />
            </label>
            <label>
              Ends at (optional)
              <input type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} />
            </label>
          </div>
          <label>
            Real claim limit (optional)
            <input
              type="number"
              min="1"
              max="1000000"
              step="1"
              value={limit}
              onChange={(event) => setLimit(event.target.value)}
              placeholder="Leave blank for no limit"
            />
          </label>
          <label className={styles.checkboxRow}>
            <input type="checkbox" checked={active} onChange={(event) => setActive(event.target.checked)} />
            <span><strong>Enable this offer when saved</strong><small>Eligibility, dates, and claim limits are checked on the server.</small></span>
          </label>
          <aside className={styles.treatPreview} aria-label="Subscriber-facing offer preview">
            <div className="kicker">Preview</div>
            <h3>{invitation || "Your invitation copy will appear here."}</h3>
            <p><strong>{formatRelationshipProfilePrice(previewPrice, currency)} for your {type === "COME_BACK" ? "first month back" : "first month"}</strong></p>
            <p className={styles.muted}>
              Then {formatRelationshipProfilePrice(normalPrice, currency)}/month · Renews monthly · Cancel anytime
            </p>
            <button type="button" className="button primary" disabled>{cta || "Stay a little closer"}</button>
            <p className={styles.muted}>Prototype only. No payment is processed.</p>
            {previewPrice >= normalPrice && <p className={styles.error}>Offer price must be lower than your regular monthly price.</p>}
          </aside>
          {!data?.regularTreat && <p className={styles.error}>Save your regular Creator Treat before creating an available offer.</p>}
          {data?.regularTreat && !data.regularTreat.active && <p className={styles.error}>Enable your Creator Treat before creating an available offer.</p>}
          {error && <p className={styles.error} role="alert">{error}</p>}
          {notice && <p className={styles.notice} role="status">{notice}</p>}
          <button
            className="button primary"
            disabled={savingOffer}
          >
            {savingOffer ? "Saving offer…" : "Create offer"}
          </button>
        </form>
        <div className={styles.stack}>
          <h3>Your offers</h3>
          {data?.promotions.length ? data.promotions.map((promotion) => (
            <article className={styles.panel} key={promotion.id}>
              <p className="kicker">{promotion.type === "FIRST_MONTH" ? "First Month" : "Come Back"} · {offerState(promotion)}</p>
              <h4>{promotion.invitationCopy}</h4>
              <p className={styles.muted}>
                {promotion.copyOrigin === "CREATOR_APPROVED_SUGGESTION" ? "You approved a product-team suggestion." : "Written by you."}
              </p>
              <p>
                {formatRelationshipProfilePrice(promotion.promotionalPriceCents, promotion.currency)} for the first
                {promotion.type === "COME_BACK" ? " month back" : " month"}, then{" "}
                {formatRelationshipProfilePrice(promotion.normalMonthlyPriceCents, promotion.currency)}/month
              </p>
              <p className={styles.muted}>
                {promotion.redemptionsUsed} claimed{promotion.redemptionLimit === null ? "" : ` of ${promotion.redemptionLimit}`}
                {promotion.endsAt ? ` · Ends ${new Date(promotion.endsAt).toLocaleString()}` : ""}
              </p>
              <button
                type="button"
                className="button secondary"
                disabled={busyId === promotion.id}
                onClick={() => void togglePromotion(promotion)}
              >
                {busyId === promotion.id ? "Saving…" : promotion.status === "ACTIVE" ? "Pause offer" : "Enable offer"}
              </button>
            </article>
          )) : <p className={styles.muted}>No offers yet.</p>}
        </div>
      </section>

      <section className={styles.panel} aria-labelledby="creator-campaigns-heading">
        <p className="kicker">PRIVATE INVITE</p>
        <h2 id="creator-campaigns-heading">Campaigns</h2>
        <p className={styles.muted}>Create a labeled link for a post, video, or direct message. Campaign links never bypass offer eligibility.</p>
        {!creatorPublished && (
          <p className={styles.muted}>Publish your Creator profile before creating or sharing campaign links.</p>
        )}
        <form className={styles.form} onSubmit={createCampaign}>
          <label>
            Campaign name
            <input required maxLength={100} value={campaignLabel} onChange={(event) => setCampaignLabel(event.target.value)} placeholder="Saturday Coffee" />
          </label>
          <label>
            Where will you share it?
            <input
              required
              list="creator-campaign-source-options"
              maxLength={80}
              value={sourceLabel}
              onChange={(event) => setSourceLabel(event.target.value)}
            />
            <datalist id="creator-campaign-source-options">
              <option value="Instagram" /><option value="TikTok" /><option value="X" />
              <option value="YouTube" /><option value="Direct" /><option value="Other" />
            </datalist>
          </label>
          <label>
            Attach an offer (optional)
            <select value={campaignPromotion} onChange={(event) => setCampaignPromotion(event.target.value)}>
              <option value="">No offer attached</option>
              {availablePromotions.map((promotion) => (
                <option value={promotion.id} key={promotion.id}>
                  {promotion.type === "FIRST_MONTH" ? "First Month" : "Come Back"} · {formatRelationshipProfilePrice(promotion.promotionalPriceCents, promotion.currency)}
                </option>
              ))}
            </select>
          </label>
          {error && <p className={styles.error} role="alert">{error}</p>}
          <button className="button primary" disabled={savingCampaign || !creatorPublished}>
            {savingCampaign ? "Creating link…" : "Create invite link"}
          </button>
        </form>
        <div className={styles.stack}>
          <h3>Campaign results</h3>
          {campaigns.length ? campaigns.map((campaign) => (
            <article className={styles.panel} key={campaign.id}>
              <p className="kicker">
                {campaign.sourceLabel} · {campaign.url ? (campaign.active ? "Active link" : "Paused link") : "Unavailable until profile is published"}
              </p>
              <h4>{campaign.label}</h4>
              <p style={{ overflowWrap: "anywhere" }}>
                {campaign.url
                  ? <a href={campaign.url} target="_blank" rel="noreferrer">{campaign.url}</a>
                  : <span className={styles.muted}>Publish your Creator profile to make this link shareable.</span>}
              </p>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(125px, 1fr))", gap: "0.5rem" }}>
                <p><strong>{campaign.metrics.visits}</strong><br /><small>Visits</small></p>
                <p><strong>{campaign.metrics.relationshipStarts}</strong><br /><small>Relationships started</small></p>
                <p><strong>{campaign.metrics.treatViews}</strong><br /><small>Treat views</small></p>
                <p><strong>{campaign.metrics.promotionViews}</strong><br /><small>Offer views</small></p>
                <p><strong>{campaign.metrics.mockSubscriptions}</strong><br /><small>Mock subscriptions</small></p>
                <p><strong>{campaign.metrics.mockReactivations}</strong><br /><small>Mock reactivations</small></p>
                <p><strong>{campaign.metrics.gifts}</strong><br /><small>Mock Gifts</small></p>
              </div>
              <p className={styles.muted}>Observed development events only; repeat loads by the same visitor count once per 30-minute session. Counts show association, not proof that this link caused a subscription.</p>
              <div className={styles.actions}>
                <button
                  type="button"
                  className="button secondary"
                  disabled={!campaign.url}
                  onClick={() => void copyCampaign(campaign)}
                >
                  {copiedCampaign === campaign.id ? "Copied" : "Copy link"}
                </button>
                <button
                  type="button"
                  className="button secondary"
                  disabled={busyId === campaign.id}
                  onClick={() => void toggleCampaign(campaign)}
                >
                  {campaign.active ? "Pause link" : "Enable link"}
                </button>
              </div>
            </article>
          )) : <p className={styles.muted}>No campaign results yet. Counts start at zero and update from captured events.</p>}
        </div>
      </section>
    </div>
  );
}