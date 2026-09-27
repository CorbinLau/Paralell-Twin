import PlatformFrame from "@/components/creator-platform/PlatformFrame";
import CreatorGiftMenuEditor from "@/components/creator-platform/CreatorGiftMenuEditor";

export default function CreatorGiftsPage() {
  return (
    <PlatformFrame
      title="Your Gift menu"
      description="Choose the optional Gifts that appear on your profile and subscriber Relationship Home."
    >
      <CreatorGiftMenuEditor />
    </PlatformFrame>
  );
}