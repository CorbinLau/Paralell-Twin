export type RelationshipProfileVisibility = "PUBLIC" | "SUBSCRIBER" | "SPECIFIC_RELATIONSHIP";
export type RelationshipProfileEntitlement = "ACTIVE" | "ENDED" | "NONE";
export type RelationshipProfilePreviewMode = "FREE" | "RELATIONSHIP_STARTED" | "SUBSCRIBER";

export function shouldOfferCreatorTreat(treatActive: boolean | null | undefined, entitled: boolean): boolean {
  return Boolean(treatActive && !entitled);
}

export type RelationshipProfileMedia = {
  id: string;
  title: string;
  caption: string;
  alt: string;
  kind: "PHOTO" | "SHORT_VIDEO";
  visibility: RelationshipProfileVisibility;
  src?: string;
  /** Only safe demo fixture artwork may be used as a blurred image preview. */
  previewSrc?: string;
  teaser?: string;
  duration?: string;
  locked: boolean;
};

export type RelationshipProfileGift = {
  id: string;
  label: string;
  emoji: string;
  amountCents: number;
  currency: string;
};

export type RelationshipProfilePromotion = {
  id: string;
  type: "FIRST_MONTH" | "COME_BACK";
  invitationCopy: string;
  ctaCopy: string;
  promotionalPriceCents: number;
  normalMonthlyPriceCents: number;
  currency: string;
};

export type RelationshipProfileViewModel = {
  creator: {
    displayName: string;
    slug: string;
    heroSrc?: string;
    heroAlt: string;
    locationLine?: string;
    bio: string;
    personalityLine?: string;
    presenceLine: string;
    verifiedStyleLabel?: string;
  };
  publicMedia: RelationshipProfileMedia[];
  subscriberMedia: RelationshipProfileMedia[];
  treat: null | {
    monthlyPriceCents: number;
    currency: string;
    invitationCopy: string;
    ctaCopy: string;
    active: boolean;
  };
  promotion: RelationshipProfilePromotion | null;
  campaignSlug: string | null;
  relationship: {
    relationshipStarted: boolean;
    entitled: boolean;
    entitlementStatus: RelationshipProfileEntitlement;
    subscribedAt: string | null;
    developmentPreview: boolean;
  };
  gifts: RelationshipProfileGift[];
  copy: {
    publicMediaHeading: string;
    publicMediaSubheading: string;
    subscriberMediaHeading: string;
    subscriberMediaSubheading: string;
    treatEyebrow: string;
    treatHeading: string;
    treatIntro?: string;
    relationshipStartedHeading: string;
    relationshipStartedCopy: string;
    relationshipHomeHeading: string;
    relationshipHomeCopy: string;
    relationshipStoryHeading?: string;
    relationshipStory?: string;
    relationshipStoryAside?: string;
    appearanceDisclosure?: string;
    giftHeading: string;
    giftSupportNote?: string;
    giftCta: string;
    renewalDisclosure: string;
    paymentDisclosure: string;
  };
};

export type CreatorPublicProfilePayload = {
  profile: {
    creatorId: string;
    displayName: string;
    slug: string;
    bio: string;
    shortLine: string;
    presenceLine: string;
    heroMediaReference: string | null;
  };
  treat: null | {
    monthlyPriceCents: number;
    currency: string;
    invitationCopy: string;
    ctaCopy: string;
  };
  promotion?: RelationshipProfilePromotion | null;
  campaignSlug?: string | null;
  content: Array<{
    id: string;
    mediaType: "PHOTO" | "VIDEO";
    caption: string;
    teaser: string;
    visibility: string;
    locked: boolean;
    mediaReference?: string;
  }>;
  relationshipStarted: boolean;
  entitled: boolean;
  entitlementStatus: RelationshipProfileEntitlement;
  subscribedAt: string | null;
  developmentPreview: boolean;
  gifts: RelationshipProfileGift[];
};

export type CreatorPreviewPayload = {
  profile: CreatorPublicProfilePayload["profile"] & { publicationStatus: string };
  treat: null | (NonNullable<CreatorPublicProfilePayload["treat"]> & { active: boolean });
  gifts: RelationshipProfileGift[];
  content: Array<{
    id: string;
    mediaType: "PHOTO" | "VIDEO";
    mediaReference: string;
    caption: string;
    teaser: string;
    visibility: string;
    publicationState: string;
  }>;
};

const defaultCopy: RelationshipProfileViewModel["copy"] = {
  publicMediaHeading: "A little bit of me",
  publicMediaSubheading: "Everyday moments I choose to share.",
  subscriberMediaHeading: "A little more of me",
  subscriberMediaSubheading: "A closer look at the moments I’ve shared.",
  treatEyebrow: "Creator Treat",
  treatHeading: "Stay a little closer",
  relationshipStartedHeading: "Your relationship has started",
  relationshipStartedCopy: "Your conversation can continue here. Subscriber-only moments stay private until the Creator Treat is active.",
  relationshipHomeHeading: "Your relationship home",
  relationshipHomeCopy: "Continue the conversation and return to the moments you share.",
  giftHeading: "If you’d like to send a little something",
  giftCta: "Send a small Gift",
  renewalDisclosure: "Renews monthly · Cancel anytime",
  paymentDisclosure: "Prototype only. No payment is processed.",
};

function mediaFromCreator(item: CreatorPublicProfilePayload["content"][number]): RelationshipProfileMedia | null {
  if (item.visibility !== "PUBLIC" && item.visibility !== "SUBSCRIBER" &&
      item.visibility !== "SPECIFIC_RELATIONSHIP") return null;
  const locked = item.locked || typeof item.mediaReference !== "string";
  return {
    id: item.id,
    title: item.caption || (item.mediaType === "PHOTO" ? "A moment shared" : "A video shared"),
    caption: item.caption,
    alt: item.caption || "Creator-authorized moment",
    kind: item.mediaType === "VIDEO" ? "SHORT_VIDEO" : "PHOTO",
    visibility: item.visibility,
    // The API is authoritative. Never pass a locked reference to the public renderer.
    src: locked ? undefined : item.mediaReference,
    teaser: item.teaser,
    locked,
  };
}

export function mapCreatorPublicProfile(payload: CreatorPublicProfilePayload): RelationshipProfileViewModel {
  const media = payload.content.flatMap((item) => {
    const normalized = mediaFromCreator(item);
    return normalized ? [normalized] : [];
  });
  return {
    creator: {
      displayName: payload.profile.displayName,
      slug: payload.profile.slug,
      heroSrc: payload.profile.heroMediaReference ?? undefined,
      heroAlt: `Profile image for ${payload.profile.displayName}`,
      bio: payload.profile.bio || payload.profile.shortLine,
      personalityLine: payload.profile.shortLine || undefined,
      presenceLine: payload.profile.presenceLine,
    },
    publicMedia: media.filter((item) => item.visibility === "PUBLIC"),
    subscriberMedia: media.filter((item) => item.visibility !== "PUBLIC"),
    treat: payload.treat ? { ...payload.treat, active: true } : null,
    promotion: payload.promotion ? { ...payload.promotion } : null,
    campaignSlug: payload.campaignSlug ?? null,
    relationship: {
      relationshipStarted: payload.relationshipStarted,
      entitled: payload.entitled,
      entitlementStatus: payload.entitlementStatus,
      subscribedAt: payload.subscribedAt,
      developmentPreview: payload.developmentPreview,
    },
    gifts: payload.gifts,
    copy: defaultCopy,
  };
}

export function mapCreatorPreview(
  payload: CreatorPreviewPayload,
  mode: RelationshipProfilePreviewMode,
): RelationshipProfileViewModel {
  const entitled = mode === "SUBSCRIBER";
  const relationshipStarted = mode !== "FREE";
  const media = payload.content.flatMap((item): RelationshipProfileMedia[] => {
    if (item.publicationState !== "PUBLISHED") return [];
    if (item.visibility !== "PUBLIC" && item.visibility !== "SUBSCRIBER" &&
        item.visibility !== "SPECIFIC_RELATIONSHIP") return [];
    // A private creator preview has no selected target for relationship-specific items.
    const visible = item.visibility === "PUBLIC" ||
      (item.visibility === "SUBSCRIBER" && entitled);
    return [{
      id: item.id,
      title: item.caption || (item.mediaType === "PHOTO" ? "A moment shared" : "A video shared"),
      caption: item.caption,
      alt: item.caption || "Creator-authorized moment",
      kind: item.mediaType === "VIDEO" ? "SHORT_VIDEO" : "PHOTO",
      visibility: item.visibility,
      src: visible ? item.mediaReference : undefined,
      teaser: item.teaser,
      locked: !visible,
    }];
  });

  return {
    creator: {
      displayName: payload.profile.displayName || "Your name",
      slug: payload.profile.slug,
      heroSrc: payload.profile.heroMediaReference ?? undefined,
      heroAlt: `Profile image for ${payload.profile.displayName || "your Creator profile"}`,
      bio: payload.profile.bio || payload.profile.shortLine,
      personalityLine: payload.profile.shortLine || undefined,
      presenceLine: payload.profile.presenceLine,
    },
    publicMedia: media.filter((item) => item.visibility === "PUBLIC"),
    subscriberMedia: media.filter((item) => item.visibility !== "PUBLIC"),
    treat: payload.treat ? { ...payload.treat } : null,
    promotion: null,
    campaignSlug: null,
    relationship: {
      relationshipStarted,
      entitled,
      entitlementStatus: entitled ? "ACTIVE" : "NONE",
      subscribedAt: null,
      developmentPreview: false,
    },
    gifts: payload.gifts,
    copy: defaultCopy,
  };
}

export function getRelationshipProfileState(
  relationship: RelationshipProfileViewModel["relationship"],
): "PUBLIC_FREE" | "RELATIONSHIP_STARTED" | "ENTITLED" | "ENTITLEMENT_ENDED" {
  if (relationship.entitled) return "ENTITLED";
  if (relationship.entitlementStatus === "ENDED") return "ENTITLEMENT_ENDED";
  if (relationship.relationshipStarted) return "RELATIONSHIP_STARTED";
  return "PUBLIC_FREE";
}

export function formatRelationshipProfilePrice(cents: number, currency: string): string {
  const locale = currency === "AUD" ? "en-AU" : "en-US";
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(cents / 100);
}

export function formatRelationshipTenure(startedAt: string | null, now = new Date()): string {
  if (!startedAt) return "Not subscribed";
  const start = new Date(startedAt);
  if (!Number.isFinite(start.getTime())) return "Date unavailable";
  const days = Math.max(0, Math.floor((now.getTime() - start.getTime()) / 86_400_000));
  return days === 0 ? "Since today" : `${days} ${days === 1 ? "day" : "days"}`;
}