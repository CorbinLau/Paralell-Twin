import PlatformFrame from "@/components/creator-platform/PlatformFrame";
import CreatorDiscovery from "@/components/creator-platform/CreatorDiscovery";

export default function DiscoverPage() {
  return <PlatformFrame audience="subscriber" eyebrow="Discover" title="Meet the Creators" description="Explore published Creator profiles and decide who you want to get to know.">
    <CreatorDiscovery />
  </PlatformFrame>;
}