"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { creatorPlatformNavigationGroupsFor } from "@/lib/creatorPlatformNavigation";
import styles from "./platform.module.css";

const activePaths: Record<string, string[]> = {
  "/creator/dashboard": ["/creator/relationships"],
  "/creator/twin": ["/creator/canon", "/creator/personas", "/creator/twin/calibrate"],
};

function isActive(href: string, pathname: string) {
  return pathname === href ||
    pathname.startsWith(`${href}/`) ||
    (activePaths[href] ?? []).some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

export default function CreatorStudioNavigation() {
  const pathname = usePathname() ?? "";
  const groups = creatorPlatformNavigationGroupsFor("creator");

  return (
    <nav className={styles.nav} aria-label="Creator workspace">
      {groups.map((group) => (
        <section className={styles.navGroup} key={group.id} aria-labelledby={`creator-nav-${group.id}`}>
          <h2 id={`creator-nav-${group.id}`} className={styles.navGroupTitle}>{group.label}</h2>
          <ul className={styles.navGroupItems}>
            {group.items.map((item) => (
              <li key={item.href}>
                <Link
                  className={styles.navLink}
                  href={item.href}
                  aria-current={isActive(item.href, pathname) ? "page" : undefined}
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </nav>
  );
}