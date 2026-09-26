import PlatformFrame from "@/components/creator-platform/PlatformFrame";
import CreatorPublicProfile from "@/components/creator-platform/CreatorPublicProfile";

export default async function PublicCreatorPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <PlatformFrame audience="subscriber" eyebrow="Creator profile" title="A little more to know" description="Public profile and Creator-authorized content.">
    <CreatorPublicProfile slug={slug} />
  </PlatformFrame>;
}