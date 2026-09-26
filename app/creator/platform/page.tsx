import PlatformFrame from "@/components/creator-platform/PlatformFrame";
import CreatorPlatformHome from "@/components/creator-platform/CreatorPlatformHome";

export default function CreatorPlatformPage() {
  return <PlatformFrame title="Your Creator space" description="Manage your Creator identity, content, monthly Treat, and private commercial activity.">
    <CreatorPlatformHome />
  </PlatformFrame>;
}