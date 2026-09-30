import { presenceSupportingCopy } from "./creatorPresencePresentation";

export type CreatorPlatformAudience = "creator" | "subscriber";

export type CreatorPlatformNavigationItem = {
  href: string;
  label: string;
};

export type CreatorPlatformNavigationGroupId =
  | "relationship-work"
  | "audience-creation"
  | "creator-controls"
  | "more";

export type CreatorPlatformNavigationGroup = {
  id: CreatorPlatformNavigationGroupId;
  label: string;
  items: CreatorPlatformNavigationItem[];
};

const creatorNavigationGroups: CreatorPlatformNavigationGroup[] = [
  {
    id: "relationship-work",
    label: "Relationship work",
    items: [{ href: "/creator/dashboard", label: "Overview" }],
  },
  {
    id: "audience-creation",
    label: "Audience & creation",
    items: [
      { href: "/creator/platform", label: "Audience" },
      { href: "/creator/content", label: "Create & upload" },
    ],
  },
  {
    id: "creator-controls",
    label: "Creator controls",
    items: [
      { href: "/creator/profile", label: "Profile" },
      { href: "/creator/twin", label: "Twin" },
      { href: "/creator/presence", label: "Presence" },
    ],
  },
  {
    id: "more",
    label: "More",
    items: [
      { href: "/creator/treat", label: "Creator Treat" },
      { href: "/creator/gifts", label: "Gifts" },
      { href: "/creator/preview", label: "Preview" },
      { href: "/creator/brain", label: "Relationship Brain · Lab" },
    ],
  },
];

export const creatorPlatformPresenceDescription = presenceSupportingCopy;

export function creatorPlatformNavigationGroupsFor(
  audience: CreatorPlatformAudience,
): CreatorPlatformNavigationGroup[] {
  return audience === "creator" ? creatorNavigationGroups : [];
}

export function creatorPlatformNavigationFor(
  audience: CreatorPlatformAudience,
): CreatorPlatformNavigationItem[] {
  return creatorPlatformNavigationGroupsFor(audience).flatMap((group) => group.items);
}