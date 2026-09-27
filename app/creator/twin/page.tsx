import Link from "next/link";
import PlatformFrame from "@/components/creator-platform/PlatformFrame";
import styles from "@/components/creator-platform/platform.module.css";

const tools = [
  {
    href: "/creator/canon",
    title: "What my Twin knows",
    description: "Manage the facts, preferences, values, and boundaries that must stay true.",
    action: "Edit what my Twin knows",
  },
  {
    href: "/creator/personas",
    title: "How my Twin sounds",
    description: "Shape different ways your Twin can express the same identity and boundaries.",
    action: "Shape my Twin’s voice",
  },
  {
    href: "/creator/twin/calibrate",
    title: "Calibrate my Twin",
    description: "Help your Twin learn your communication style through guided choices.",
    action: "Continue calibration",
  },
];

export default function CreatorTwinPage() {
  return (
    <PlatformFrame title="Your Twin" description="Manage what your Twin knows, how it sounds, and how it learns your voice.">
      <div className={styles.stack}>
        {tools.map((tool) => (
          <section className={styles.panel} key={tool.href}>
            <h2>{tool.title}</h2>
            <p>{tool.description}</p>
            <Link className="button secondary" href={tool.href}>{tool.action}</Link>
          </section>
        ))}
      </div>
    </PlatformFrame>
  );
}