import PlatformFrame from "@/components/creator-platform/PlatformFrame";
import CreatorPreview from "@/components/creator-platform/CreatorPreview";

export default function CreatorPreviewPage() {
  return <PlatformFrame title="Preview your profile" description="See the subscriber-facing version before sharing your profile.">
    <CreatorPreview />
  </PlatformFrame>;
}