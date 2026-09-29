import PlatformFrame from "@/components/creator-platform/PlatformFrame";
import CreatorContentLibrary from "@/components/creator-platform/CreatorContentLibrary";

export default function CreatorContentPage() {
  return <PlatformFrame title="Smart Media Library" description="Upload Creator-authorized photos and videos, label them for the pilot, and control future routing readiness without sending anything automatically.">
    <CreatorContentLibrary />
  </PlatformFrame>;
}
