import { notFound } from "next/navigation";
import PresenceLab from "./PresenceLab";
import styles from "./PresenceLab.module.css";

export const dynamic = "force-dynamic";

export default function PresenceLabPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <PresenceLab className={styles.root} />;
}