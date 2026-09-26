import Link from "next/link";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import {
  creatorPlatformNavigationFor,
  creatorPlatformPresenceDescription,
} from "@/lib/creatorPlatformNavigation";
import styles from "./platform.module.css";

export default function PlatformFrame({
  eyebrow = "Creator space",
  title,
  description,
  children,
  audience = "creator",
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  children: React.ReactNode;
  audience?: "creator" | "subscriber";
}) {
  const navigation = creatorPlatformNavigationFor(audience);
  return (
    <>
      <Nav />
      <main className="container section">
        <header className={styles.heading}>
          <div>
            <div className="kicker">{eyebrow}</div>
            <h1>{title}</h1>
            {description && <p className="sectionIntro">{description}</p>}
          </div>
          <Link
            className={audience === "creator" ? "button secondary" : styles.quietLink}
            href={audience === "creator" ? "/discover" : "/creator/apply"}
          >
            {audience === "creator" ? "Discover Creators" : "For Creators: apply"}
          </Link>
        </header>
        {navigation.length > 0 && <>
          <nav className={styles.nav} aria-label="Creator tools">
            {navigation.map((item) => <Link key={item.href} href={item.href}>{item.label}</Link>)}
          </nav>
          <p className={styles.presenceNote}>{creatorPlatformPresenceDescription}</p>
        </>}
        {children}
      </main>
      <Footer />
    </>
  );
}