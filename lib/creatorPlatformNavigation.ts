export type CreatorPlatformAudience = "creator" | "subscriber";

export type CreatorPlatformNavigationItem = {
  href: string;
  label: string;
};

const creatorNavigationItems: CreatorPlatformNavigationItem[] = [
  { href: "/creator/platform", label: "Your space" },
  { href: "/creator/profile", label: "Profile" },
  { href: "/creator/content", label: "Content" },
  { href: "/creator/treat", label: "Creator Treat" },
  { href: "/creator/gifts", label: "Gifts" },
  { href: "/creator/presence", label: "Private presence" },
  { href: "/creator/preview", label: "Preview" },
  { href: "/creator/twin/calibrate", label: "Calibrate my Twin" },
];

export const creatorPlatformPresenceDescription =
  "Allow your Twin to proactively maintain relationship continuity when appropriate. It stays off until you explicitly opt in.";

export function creatorPlatformNavigationFor(
  audience: CreatorPlatformAudience,
): CreatorPlatformNavigationItem[] {
  return audience === "creator" ? creatorNavigationItems : [];
}