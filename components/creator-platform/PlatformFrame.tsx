import Link from "next/link";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import CreatorStudioNavigation from "./CreatorStudioNavigation";
import styles from "./platform.module.css";

export default function PlatformFrame({
  eyebrow = "Creator space",
  title,
  description,
  children,
  audience = "creator",
  navVariant = "standard",
  showHeaderAction = true,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  children: React.ReactNode;
  audience?: "creator" | "subscriber";
  navVariant?: "standard" | "discover";
  showHeaderAction?: boolean;
}) {
  return (
    <>
      <Nav variant={navVariant} />
      <main className="container section">
        <header className={styles.heading}>
          <div>
            <div className="kicker">{eyebrow}</div>
            <h1>{title}</h1>
            {description && <p className="sectionIntro">{description}</p>}
          </div>
          {showHeaderAction && (
            <Link
              className={audience === "creator" ? "button secondary" : styles.quietLink}
              href={audience === "creator" ? "/discover" : "/creator/apply"}
            >
              {audience === "creator" ? "Discover Creators" : "For Creators: apply"}
            </Link>
          )}
        </header>
        {audience === "creator" && <CreatorStudioNavigation />}
        {children}
      </main>
      <Footer />
    </>
  );
}