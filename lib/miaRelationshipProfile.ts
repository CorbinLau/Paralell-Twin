import {
  MIA_GIFTS,
  MIA_HERO_IMAGE,
  MIA_MONTHLY_PRICE_CENTS,
  MIA_PROFILE_COPY,
  MIA_PUBLIC_MEDIA,
  MIA_SUBSCRIBER_MEDIA,
  type MiaRelationshipDemoState,
} from "./miaRelationshipEconomy";
import type { RelationshipProfileMedia, RelationshipProfileViewModel } from "./relationshipProfile";

function mapMiaMedia(
  media: typeof MIA_PUBLIC_MEDIA[number] | typeof MIA_SUBSCRIBER_MEDIA[number],
  entitled: boolean,
): RelationshipProfileMedia {
  const locked = media.scope === "SUBSCRIBER" && !entitled;
  return {
    id: media.id,
    title: media.title,
    caption: media.caption,
    alt: media.alt,
    kind: media.kind,
    visibility: media.scope,
    src: locked ? undefined : media.src,
    // These are safe, local Mia demo fixtures—not Creator-owned locked media.
    previewSrc: locked ? media.src : undefined,
    teaser: media.previewTeaser,
    duration: media.duration,
    locked,
  };
}

export function mapMiaRelationshipProfile(state: MiaRelationshipDemoState): RelationshipProfileViewModel {
  const entitled = state.subscribed;
  return {
    creator: {
      displayName: "Mia",
      slug: "mia",
      heroSrc: MIA_HERO_IMAGE.src,
      heroAlt: MIA_HERO_IMAGE.alt,
      locationLine: MIA_PROFILE_COPY.locationLine,
      bio: MIA_PROFILE_COPY.bio,
      presenceLine: MIA_PROFILE_COPY.presence,
      verifiedStyleLabel: "Verified-style demo profile",
    },
    publicMedia: MIA_PUBLIC_MEDIA.map((media) => mapMiaMedia(media, entitled)),
    subscriberMedia: MIA_SUBSCRIBER_MEDIA.map((media) => mapMiaMedia(media, entitled)),
    treat: {
      monthlyPriceCents: MIA_MONTHLY_PRICE_CENTS,
      currency: "AUD",
      invitationCopy: MIA_PROFILE_COPY.creatorTreat,
      ctaCopy: MIA_PROFILE_COPY.subscriptionCta,
      active: true,
    },
    promotion: null,
    campaignSlug: null,
    relationship: {
      relationshipStarted: entitled,
      entitled,
      entitlementStatus: entitled ? "ACTIVE" : "NONE",
      subscribedAt: state.subscribedAt,
      developmentPreview: false,
    },
    gifts: MIA_GIFTS.map((gift) => ({
      id: gift.id,
      label: gift.label,
      emoji: gift.emoji,
      amountCents: gift.amountCents,
      currency: "AUD",
    })),
    copy: {
      publicMediaHeading: MIA_PROFILE_COPY.publicMediaHeading,
      publicMediaSubheading: "Coffee runs, fresh air, and the occasional attempt to have a plan.",
      subscriberMediaHeading: MIA_PROFILE_COPY.subscriberMediaHeading,
      subscriberMediaSubheading: MIA_PROFILE_COPY.subscriberMediaSubheading,
      treatEyebrow: "A closer circle with Mia",
      treatHeading: MIA_PROFILE_COPY.invitation,
      treatIntro: MIA_PROFILE_COPY.privateMediaIntro,
      relationshipStartedHeading: "We can start wherever we left off.",
      relationshipStartedCopy: "Your relationship has started. Subscriber-only moments remain private unless the Creator Treat is active.",
      relationshipHomeHeading: "What staying close feels like",
      relationshipHomeCopy: MIA_PROFILE_COPY.relationshipHomePassage,
      relationshipStoryHeading: "What staying close feels like",
      relationshipStory: MIA_PROFILE_COPY.relationshipHomePassage,
      relationshipStoryAside: "Our conversations can carry shared context forward, and sometimes I might pop in myself.",
      appearanceDisclosure: MIA_PROFILE_COPY.appearanceDisclosure,
      giftHeading: MIA_PROFILE_COPY.giftHeading,
      giftSupportNote: MIA_PROFILE_COPY.giftSupportNote,
      giftCta: MIA_PROFILE_COPY.giftCta,
      renewalDisclosure: MIA_PROFILE_COPY.renewalDisclosure,
      paymentDisclosure: "Demo only · No payment or renewal is processed.",
    },
  };
}