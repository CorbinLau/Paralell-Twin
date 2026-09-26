import PlatformFrame from "@/components/creator-platform/PlatformFrame";
import CreatorTreatEditor from "@/components/creator-platform/CreatorTreatEditor";

export default function CreatorTreatPage() {
  return <PlatformFrame title="Creator Treat & Offers" description="Set your regular relationship invitation, create eligible offers, and share campaign links. No real payments are processed in this prototype.">
    <CreatorTreatEditor />
  </PlatformFrame>;
}