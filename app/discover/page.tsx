import PlatformFrame from "@/components/creator-platform/PlatformFrame";
import CreatorDiscovery from "@/components/creator-platform/CreatorDiscovery";
import styles from "@/components/creator-platform/platform.module.css";

export default function DiscoverPage() {
  return (
    <div className={styles.discoverPage}>
      <PlatformFrame
        audience="subscriber"
        navVariant="discover"
        showHeaderAction={false}
        eyebrow="Discover"
        title="Meet the Creators"
        description="Meet the person behind each profile, then start a conversation with someone you want to know better."
      >
        <CreatorDiscovery />
      </PlatformFrame>
    </div>
  );
}