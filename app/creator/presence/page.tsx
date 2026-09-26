import { notFound } from "next/navigation";
import PresenceControls from "./PresenceControls";
import styles from "./PresenceControls.module.css";

export const dynamic = "force-dynamic";

export default function CreatorPresencePage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <main className={styles.page}><PresenceControls /></main>;
}