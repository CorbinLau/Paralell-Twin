import PlatformFrame from "@/components/creator-platform/PlatformFrame";
import CreatorDiscovery from "@/components/creator-platform/CreatorDiscovery";

export default function DiscoverPage() {
  return <PlatformFrame audience="subscriber" eyebrow="Discover" title="Meet the Creators" description="Meet the person behind each profile, then start a conversation with someone you want to know better.">
    <CreatorDiscovery />
  </PlatformFrame>;
}