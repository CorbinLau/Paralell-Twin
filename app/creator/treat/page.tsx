import PlatformFrame from "@/components/creator-platform/PlatformFrame";
import CreatorTreatEditor from "@/components/creator-platform/CreatorTreatEditor";

export default function CreatorTreatPage() {
  return <PlatformFrame title="Creator Treat" description="Set one clear monthly relationship price and invitation. No real payments are processed in this prototype.">
    <CreatorTreatEditor />
  </PlatformFrame>;
}