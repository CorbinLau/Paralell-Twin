export const MIA_MONTHLY_PRICE_CENTS = 1499;
export const MIA_ECONOMY_STORAGE_KEY = "jume:relationship-economy:mia:v0.1";

export const MIA_REVENUE_REFERENCE = {
  creatorPercent: 80,
  jumePercent: 20,
} as const;

export const MIA_GIFTS = [
  { id: "coffee", label: "Coffee", emoji: "☕", amountCents: 500, note: "A little iced-latte support.", receipt: "A coffee for Mia." },
  { id: "beer", label: "Beer", emoji: "🍺", amountCents: 800, note: "For the end-of-week exhale.", receipt: "A beer for Mia." },
  { id: "cocktail", label: "Cocktail", emoji: "🍸", amountCents: 1200, note: "A tiny night-out fund.", receipt: "A cocktail for Mia." },
  { id: "flowers", label: "Flowers", emoji: "💐", amountCents: 2000, note: "A bright spot for the week.", receipt: "Flowers for Mia." },
] as const;

export const MIA_PROFILE_COPY = {
  locationLine: "Sydney · usually up too late",
  bio: "I’m probably either getting coffee, planning somewhere to disappear for the weekend, or pretending I’ll sleep early tonight.",
  presence: "Here, when I can be.",
  publicMediaHeading: "A little bit of me",
  subscriberMediaHeading: "A little more of me",
  subscriberMediaSubheading: "things I don't really post anywhere else.",
  invitation: "okay… nosy aren't you? 😉",
  privateMediaIntro: "I keep the more private stuff in here.",
  creatorTreat: "Keep my iced latte problem alive and I'll let you stay.",
  relationshipPassage: "Stay a little closer. We can pick up where we left off, and there’s more of my everyday life in here, too. Sometimes I might pop in myself.",
  relationshipHomePassage: "A place for our conversations to pick back up, with more of my everyday life along the way.",
  appearanceDisclosure: "Human appearances are occasional, not guaranteed.",
  subscriptionCta: "Fine… coffee's on me",
  renewalDisclosure: "Renews monthly · Cancel anytime",
  giftHeading: "A little support, if you feel like it.",
  giftSupportNote: "A small way to send Mia a little something.",
  giftCta: "Send Mia a little something",
} as const;

export type MiaGiftId = typeof MIA_GIFTS[number]["id"];
export type MiaMockGift = {
  id: string;
  giftId: MiaGiftId;
  amountCents: number;
  createdAt: string;
};

export type MiaRelationshipDemoState = {
  subscribed: boolean;
  subscribedAt: string | null;
  gifts: MiaMockGift[];
};

export type MiaMediaFixture = {
  id: string;
  title: string;
  caption: string;
  alt: string;
  src: string;
  scope: "PUBLIC" | "SUBSCRIBER";
  appEligible: true;
  kind: "PHOTO" | "SHORT_VIDEO";
  previewTeaser?: string;
  duration?: string;
};

export const MIA_PUBLIC_MEDIA: MiaMediaFixture[] = [
  {
    id: "coffee-window",
    title: "First coffee, eventually",
    caption: "Oat milk, extra ice, no real plan.",
    alt: "Mia holding an iced coffee by a sunny cafe window.",
    src: "/images/relationship-economy/mia-public-coffee.jpg",
    scope: "PUBLIC",
    appEligible: true,
    kind: "PHOTO",
  },
  {
    id: "coastal-walk",
    title: "A little air",
    caption: "The long way back along the water.",
    alt: "Mia walking beside the coast in soft afternoon light.",
    src: "/images/relationship-economy/mia-public-coast.jpg",
    scope: "PUBLIC",
    appEligible: true,
    kind: "PHOTO",
  },
  {
    id: "weekend-train",
    title: "Out of office-ish",
    caption: "A window seat and absolutely no itinerary.",
    alt: "Mia looking out of a train window at green coastal scenery.",
    src: "/images/relationship-economy/mia-public-weekend.jpg",
    scope: "PUBLIC",
    appEligible: true,
    kind: "PHOTO",
  },
];

export const MIA_SUBSCRIBER_MEDIA: MiaMediaFixture[] = [
  {
    id: "slow-morning",
    title: "A slow morning",
    caption: "The unedited, still-in-my-sweater version.",
    alt: "Mia relaxing at home with a mug in an oversized sweater.",
    src: "/images/relationship-economy/mia-private-everyday.jpg",
    scope: "SUBSCRIBER",
    appEligible: true,
    kind: "PHOTO",
    previewTeaser: "still in my sweater…",
  },
  {
    id: "mirror-note",
    title: "Before I left",
    caption: "A quick mirror photo from a normal Tuesday.",
    alt: "Mia taking a casual mirror photo in a fully covering lavender top.",
    src: "/images/relationship-economy/mia-private-mirror.jpg",
    scope: "SUBSCRIBER",
    appEligible: true,
    kind: "PHOTO",
    previewTeaser: "okay, I nearly didn't post this",
  },
  {
    id: "late-pasta",
    title: "The midnight pasta experiment",
    caption: "A tiny kitchen interruption.",
    alt: "Mia laughing while making pasta at home.",
    src: "/images/relationship-economy/mia-private-video.jpg",
    scope: "SUBSCRIBER",
    appEligible: true,
    kind: "SHORT_VIDEO",
    duration: "0:16",
    previewTeaser: "this seemed like a good idea at midnight",
  },
  {
    id: "playlist-break",
    title: "Making a playlist",
    caption: "Headphones on. Replies later.",
    alt: "Mia at a home desk with headphones and an acoustic guitar nearby.",
    src: "/images/relationship-economy/mia-private-bts.jpg",
    scope: "SUBSCRIBER",
    appEligible: true,
    kind: "PHOTO",
    previewTeaser: "headphones on. replies later.",
  },
];

export const MIA_HERO_IMAGE = {
  src: "/images/relationship-economy/mia-hero.jpg",
  alt: "Portrait of Mia, a fictional adult Creator in the JUME demo.",
};

export function createEmptyMiaDemoState(): MiaRelationshipDemoState {
  return { subscribed: false, subscribedAt: null, gifts: [] };
}

export function parseMiaDemoState(value: unknown): MiaRelationshipDemoState | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const candidate = value as Partial<MiaRelationshipDemoState>;
  if (typeof candidate.subscribed !== "boolean" ||
      !(candidate.subscribedAt === null || typeof candidate.subscribedAt === "string") ||
      !Array.isArray(candidate.gifts)) return null;
  if (candidate.subscribed !== (candidate.subscribedAt !== null)) return null;

  const validGifts = candidate.gifts.every((gift) => {
    if (!gift || typeof gift !== "object") return false;
    const item = gift as Partial<MiaMockGift>;
    const option = MIA_GIFTS.find((entry) => entry.id === item.giftId);
    return typeof item.id === "string" && item.id.length > 0 &&
      typeof item.createdAt === "string" && Number.isFinite(Date.parse(item.createdAt)) &&
      Boolean(option) && item.amountCents === option?.amountCents;
  });
  if (!validGifts) return null;
  return candidate as MiaRelationshipDemoState;
}

export function startMiaMockSubscription(
  state: MiaRelationshipDemoState,
  subscribedAt: string,
): MiaRelationshipDemoState {
  if (!Number.isFinite(Date.parse(subscribedAt))) throw new Error("Subscription date is invalid.");
  if (state.subscribed) return state;
  return { ...state, subscribed: true, subscribedAt, gifts: [...state.gifts] };
}

export function recordMiaMockGift(
  state: MiaRelationshipDemoState,
  giftId: MiaGiftId,
  createdAt: string,
  id: string,
): MiaRelationshipDemoState {
  if (!state.subscribed) throw new Error("A mock relationship is required before sending a Gift.");
  const gift = MIA_GIFTS.find((option) => option.id === giftId);
  if (!gift) throw new Error("Gift option is unavailable.");
  if (!id.trim() || !Number.isFinite(Date.parse(createdAt))) throw new Error("Gift event details are invalid.");
  return {
    ...state,
    gifts: [{ id, giftId, amountCents: gift.amountCents, createdAt }, ...state.gifts],
  };
}

export function getMiaMediaVisibility(
  media: Pick<MiaMediaFixture, "scope">,
  subscribed: boolean,
): "VISIBLE" | "BLURRED" {
  return media.scope === "PUBLIC" || subscribed ? "VISIBLE" : "BLURRED";
}

export function shouldOpenMiaSubscriptionSheet(
  media: Pick<MiaMediaFixture, "scope">,
  subscribed: boolean,
): boolean {
  return media.scope === "SUBSCRIBER" && !subscribed;
}

export type CommercialPeriod = "month" | "all";

export function getMiaCommercialSummary(
  state: MiaRelationshipDemoState,
  period: CommercialPeriod,
  now = new Date(),
) {
  const gifts = state.gifts.filter((gift) => {
    if (period === "all") return true;
    const date = new Date(gift.createdAt);
    return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
  });
  const giftTotalCents = gifts.reduce((sum, gift) => sum + gift.amountCents, 0);
  const mockPlanValueCents = state.subscribed ? MIA_MONTHLY_PRICE_CENTS : 0;
  const totalMockSpendCents = giftTotalCents + mockPlanValueCents;
  const referenceCreatorShareCents = Math.round(MIA_MONTHLY_PRICE_CENTS * MIA_REVENUE_REFERENCE.creatorPercent / 100);
  const referenceJumeShareCents = MIA_MONTHLY_PRICE_CENTS - referenceCreatorShareCents;
  return {
    activeSubscribers: state.subscribed ? 1 : 0,
    subscriptionStatus: state.subscribed ? "Active · mock state" : "Free",
    subscriptionStartedAt: state.subscribedAt,
    monthlyPlanValueCents: mockPlanValueCents,
    giftCount: gifts.length,
    giftTotalCents,
    totalMockSpendCents,
    referenceCreatorShareCents,
    referenceJumeShareCents,
    topSupporter: totalMockSpendCents > 0
      ? { label: "Demo Subscriber", mockValueCents: totalMockSpendCents, giftTotalCents }
      : null,
    recentGifts: gifts.slice(0, 5),
    billingNotice: "Display-only mock values. No payment, renewal, or payout is processed or recorded.",
  };
}

export function formatMiaMoney(cents: number): string {
  return new Intl.NumberFormat("en-AU", {
    style: "currency",
    currency: "AUD",
  }).format(cents / 100);
}

export function getRelationshipTenure(subscribedAt: string | null, now = new Date()): string {
  if (!subscribedAt) return "Not subscribed";
  const start = new Date(subscribedAt);
  if (!Number.isFinite(start.getTime())) return "Date unavailable";
  const days = Math.max(0, Math.floor((now.getTime() - start.getTime()) / 86_400_000));
  return days === 0 ? "Since today" : `${days} ${days === 1 ? "day" : "days"}`;
}