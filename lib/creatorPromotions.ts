export type PromotionType = "FIRST_MONTH" | "COME_BACK";
export type PromotionStatus = "ACTIVE" | "DISABLED";
export type PromotionCopyOrigin = "CREATOR_APPROVED_SUGGESTION" | "CREATOR_AUTHORED";

export type CreatorPromotion = {
  id: string;
  creatorId: string;
  type: PromotionType;
  status: PromotionStatus;
  invitationCopy: string;
  ctaCopy: string;
  copyOrigin: PromotionCopyOrigin;
  promotionalPriceCents: number;
  normalMonthlyPriceCents: number;
  currency: string;
  startsAt: string;
  endsAt: string | null;
  redemptionLimit: number | null;
  redemptionsUsed: number;
};

export function mapCreatorPromotionRow(row: Record<string, unknown>): CreatorPromotion {
  const dateString = (value: unknown) => value instanceof Date
    ? value.toISOString()
    : typeof value === "string"
      ? value
      : "";
  return {
    id: String(row.id),
    creatorId: String(row.creator_id),
    type: row.promotion_type as PromotionType,
    status: row.status as PromotionStatus,
    invitationCopy: String(row.invitation_copy),
    ctaCopy: String(row.cta_copy),
    copyOrigin: row.copy_origin as PromotionCopyOrigin,
    promotionalPriceCents: Number(row.promotional_price_cents),
    normalMonthlyPriceCents: Number(row.normal_monthly_price_cents),
    currency: String(row.currency),
    startsAt: dateString(row.starts_at),
    endsAt: row.ends_at == null ? null : dateString(row.ends_at),
    redemptionLimit: row.redemption_limit == null ? null : Number(row.redemption_limit),
    redemptionsUsed: Number(row.redemptions_used),
  };
}

export type PromotionEligibilityState = {
  hasPreviousPaidSubscription: boolean;
  currentlyEntitled: boolean;
};

export function isPromotionEligible(
  promotion: CreatorPromotion,
  relationship: PromotionEligibilityState,
  now = new Date(),
): boolean {
  if (promotion.status !== "ACTIVE") return false;
  if (promotion.startsAt && new Date(promotion.startsAt).getTime() > now.getTime()) return false;
  if (promotion.endsAt && new Date(promotion.endsAt).getTime() <= now.getTime()) return false;
  if (promotion.redemptionLimit !== null && promotion.redemptionsUsed >= promotion.redemptionLimit) return false;
  if (relationship.currentlyEntitled) return false;
  if (promotion.type === "FIRST_MONTH") return !relationship.hasPreviousPaidSubscription;
  return relationship.hasPreviousPaidSubscription;
}

export function chooseEligiblePromotion(
  promotions: CreatorPromotion[],
  relationship: PromotionEligibilityState,
  now = new Date(),
): CreatorPromotion | null {
  const wantedType: PromotionType = relationship.hasPreviousPaidSubscription ? "COME_BACK" : "FIRST_MONTH";
  return promotions.find(
    (promotion) => promotion.type === wantedType && isPromotionEligible(promotion, relationship, now),
  ) ?? null;
}

export function campaignSlugFromLabel(label: string, uniqueSuffix: string): string {
  const base = label
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");
  const suffix = uniqueSuffix.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8);
  return `${base || "invite"}-${suffix || "link"}`.slice(0, 100);
}

export function isPublicCampaignMatch(
  campaign: { creatorId: string; slug: string; status: string } | null | undefined,
  creatorId: string,
  requestedCampaign: string | null,
): boolean {
  return Boolean(
    campaign &&
    requestedCampaign &&
    campaign.creatorId === creatorId &&
    campaign.slug === requestedCampaign &&
    campaign.status === "ACTIVE",
  );
}

export function canChooseUnattributedPromotion(
  campaignParameterPresent: boolean,
  campaignTouchId: string | null,
): boolean {
  return !campaignParameterPresent && campaignTouchId === null;
}

export type CommercialEventForMetrics = {
  eventType: string;
  campaignId: string | null;
  campaignLabel?: string | null;
  sourceLabel?: string | null;
  createdAt: string;
};

export type CampaignMetrics = {
  visits: number;
  relationshipStarts: number;
  treatViews: number;
  promotionViews: number;
  mockSubscriptions: number;
  mockReactivations: number;
  gifts: number;
};

export function summarizeCampaignEvents(events: CommercialEventForMetrics[]): CampaignMetrics {
  return events.reduce<CampaignMetrics>((metrics, event) => {
    switch (event.eventType) {
      case "CAMPAIGN_VISIT": metrics.visits += 1; break;
      case "RELATIONSHIP_START": metrics.relationshipStarts += 1; break;
      case "TREAT_VIEW": metrics.treatViews += 1; break;
      case "PROMOTION_VIEW": metrics.promotionViews += 1; break;
      case "SUBSCRIPTION_STARTED": metrics.mockSubscriptions += 1; break;
      case "SUBSCRIPTION_REACTIVATED": metrics.mockReactivations += 1; break;
      case "GIFT_SENT": metrics.gifts += 1; break;
    }
    return metrics;
  }, {
    visits: 0,
    relationshipStarts: 0,
    treatViews: 0,
    promotionViews: 0,
    mockSubscriptions: 0,
    mockReactivations: 0,
    gifts: 0,
  });
}

export type CampaignAttributionEvent = {
  eventType: string;
  campaignId: string | null;
  campaignLabel?: string | null;
  sourceLabel?: string | null;
  createdAt: string;
  eventOrder?: number;
};

export function deriveCampaignAttribution(events: CampaignAttributionEvent[]) {
  const ordered = [...events].sort(
    (left, right) => left.eventOrder !== undefined && right.eventOrder !== undefined
      ? left.eventOrder - right.eventOrder
      : new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime(),
  );
  const touches = ordered.filter((event) => event.campaignId !== null);
  const conversions = touches.filter(
    (event) => event.eventType === "SUBSCRIPTION_STARTED" || event.eventType === "SUBSCRIPTION_REACTIVATED",
  );
  const summarize = (event: CampaignAttributionEvent | undefined) => event ? {
    campaignId: event.campaignId,
    campaignLabel: event.campaignLabel ?? null,
    sourceLabel: event.sourceLabel ?? null,
  } : null;
  return {
    original: summarize(touches[0]),
    lastTouch: summarize(touches[touches.length - 1]),
    conversion: summarize(conversions[conversions.length - 1]),
  };
}