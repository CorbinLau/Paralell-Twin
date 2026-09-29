export const CREATOR_MEDIA_ACCESS_MODES = [
  "PUBLIC",
  "FOLLOWER",
  "SUBSCRIBER",
  "PPV",
  "SUBSCRIBER_PPV",
] as const;

export type CreatorMediaAccessMode = typeof CREATOR_MEDIA_ACCESS_MODES[number];
export type CreatorMediaRoutingStatus = "INACTIVE" | "READY_FOR_ROUTING";

export type CreatorMediaMetadata = {
  theme: string;
  accessMode: CreatorMediaAccessMode;
  ppvPriceCents: number | null;
  routingStatus: CreatorMediaRoutingStatus;
};

export type CreatorMediaMetadataResult =
  | { ok: true; value: CreatorMediaMetadata }
  | { ok: false; reason: "invalid_theme" | "invalid_access_mode" | "invalid_price" | "invalid_routing_status" };

const paidAccessModes: readonly CreatorMediaAccessMode[] = ["PPV", "SUBSCRIBER_PPV"];

export function creatorMediaAccessModeUsesPrice(accessMode: CreatorMediaAccessMode): boolean {
  return paidAccessModes.includes(accessMode);
}

export function creatorMediaAccessModeRequiresFutureRouting(accessMode: CreatorMediaAccessMode): boolean {
  return accessMode === "FOLLOWER" || creatorMediaAccessModeUsesPrice(accessMode);
}

export function parseCreatorMediaMetadata(input: {
  theme: unknown;
  accessMode: unknown;
  ppvPriceCents: unknown;
  routingStatus: unknown;
}): CreatorMediaMetadataResult {
  if (typeof input.theme !== "string" || input.theme.trim().length < 1 || input.theme.trim().length > 80) {
    return { ok: false, reason: "invalid_theme" };
  }
  if (!CREATOR_MEDIA_ACCESS_MODES.includes(input.accessMode as CreatorMediaAccessMode)) {
    return { ok: false, reason: "invalid_access_mode" };
  }
  if (input.routingStatus !== "INACTIVE" && input.routingStatus !== "READY_FOR_ROUTING") {
    return { ok: false, reason: "invalid_routing_status" };
  }

  const accessMode = input.accessMode as CreatorMediaAccessMode;
  const rawPrice = input.ppvPriceCents;
  const ppvPriceCents = rawPrice === null || rawPrice === undefined || rawPrice === ""
    ? null
    : typeof rawPrice === "number"
      ? rawPrice
      : typeof rawPrice === "string" && /^\d+$/.test(rawPrice)
        ? Number(rawPrice)
        : Number.NaN;
  if (
    creatorMediaAccessModeUsesPrice(accessMode)
      ? !Number.isInteger(ppvPriceCents) || Number(ppvPriceCents) < 100 || Number(ppvPriceCents) > 100000
      : ppvPriceCents !== null
  ) {
    return { ok: false, reason: "invalid_price" };
  }

  return {
    ok: true,
    value: {
      theme: input.theme.trim(),
      accessMode,
      ppvPriceCents,
      routingStatus: input.routingStatus,
    },
  };
}

export function isCreatorMediaRoutable(item: {
  routingStatus: CreatorMediaRoutingStatus;
  deletionRequestedAt: Date | string | null;
  hasProtectedMedia: boolean;
}): boolean {
  return item.routingStatus === "READY_FOR_ROUTING" &&
    item.deletionRequestedAt === null &&
    item.hasProtectedMedia;
}

export function isCreatorMediaRoutingPermissionValid(input: {
  routingStatus: CreatorMediaRoutingStatus;
  twinPermission: "TWIN_ALLOWED" | "HUMAN_ONLY";
}): boolean {
  return input.routingStatus !== "READY_FOR_ROUTING" || input.twinPermission === "TWIN_ALLOWED";
}
