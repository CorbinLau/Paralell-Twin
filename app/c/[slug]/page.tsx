import CreatorPublicProfile from "@/components/creator-platform/CreatorPublicProfile";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";

export default async function PublicCreatorPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams?: Promise<{ campaign?: string | string[] }>;
}) {
  const { slug } = await params;
  const query = searchParams ? await searchParams : {};
  const campaignValue = Array.isArray(query.campaign) ? query.campaign[0] : query.campaign;
  return (
    <>
      <Nav />
      <main className="section">
          <CreatorPublicProfile slug={slug} campaignSlug={campaignValue} />
      </main>
      <Footer />
    </>
  );
}