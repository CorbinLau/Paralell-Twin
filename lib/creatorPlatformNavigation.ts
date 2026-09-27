import { presenceSupportingCopy } from "./creatorPresencePresentation";

export type CreatorPlatformAudience = "creator" | "subscriber";

export type CreatorPlatformNavigationItem = {
  href: string;
  label: string;
};

const creatorNavigationItems: CreatorPlatformNavigationItem[] = [
  { href: "/creator/dashboard", label: "Overview" },
  { href: "/creator/profile", label: "Profile" },
  { href: "/creator/content", label: "Content" },
  { href: "/creator/treat", label: "Creator Treat" },
  { href: "/creator/gifts", label: "Gifts" },
  { href: "/creator/presence", label: "Presence" },
  { href: "/creator/twin", label: "Twin" },
  { href: "/creator/brain", label: "Relationships" },
  { href: "/creator/preview", label: "Preview" },
];

export const creatorPlatformPresenceDescription = presenceSupportingCopy;

export function creatorPlatformNavigationFor(
  audience: CreatorPlatformAudience,
): CreatorPlatformNavigationItem[] {
  return audience === "creator" ? creatorNavigationItems : [];
}