import PlatformFrame from "@/components/creator-platform/PlatformFrame";
import CreatorContentLibrary from "@/components/creator-platform/CreatorContentLibrary";

export default function CreatorContentPage() {
  return <PlatformFrame title="Your content library" description="Manage Creator-authorized photos and video details, with visibility separate from profile publication.">
    <CreatorContentLibrary />
  </PlatformFrame>;
}