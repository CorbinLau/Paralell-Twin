import Link from "next/link";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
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
        {audience === "creator" && <nav className={styles.nav} aria-label="Creator tools">
          <Link href="/creator/platform">Your space</Link>
          <Link href="/creator/profile">Profile</Link>
          <Link href="/creator/content">Content</Link>
          <Link href="/creator/treat">Creator Treat</Link>
          <Link href="/creator/preview">Preview</Link>
          <Link href="/creator/twin/calibrate">Calibrate my Twin</Link>
        </nav>}
        {children}
      </main>
      <Footer />
    </>
  );
}