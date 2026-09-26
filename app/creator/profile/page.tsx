import PlatformFrame from "@/components/creator-platform/PlatformFrame";
import CreatorProfileEditor from "@/components/creator-platform/CreatorProfileEditor";

export default function CreatorProfilePage() {
  return <PlatformFrame title="Your profile" description="Tell people who you are and decide when your profile is ready to publish.">
    <CreatorProfileEditor />
  </PlatformFrame>;
}