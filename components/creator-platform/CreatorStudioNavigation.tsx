"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { creatorPlatformNavigationFor } from "@/lib/creatorPlatformNavigation";
import styles from "./platform.module.css";

const activePaths: Record<string, string[]> = {
  "/creator/dashboard": ["/creator/platform"],
  "/creator/twin": ["/creator/canon", "/creator/personas", "/creator/twin/calibrate"],
  "/creator/brain": ["/creator/relationships"],
};

function isActive(href: string, pathname: string) {
  return pathname === href ||
    pathname.startsWith(`${href}/`) ||
    (activePaths[href] ?? []).some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

export default function CreatorStudioNavigation() {
  const pathname = usePathname() ?? "";
  const navigation = creatorPlatformNavigationFor("creator");

  return (
    <nav className={styles.nav} aria-label="Creator tools">
      {navigation.map((item) => (
        <Link key={item.href} href={item.href} aria-current={isActive(item.href, pathname) ? "page" : undefined}>
          {item.label}
        </Link>
      ))}
    </nav>
  );
}