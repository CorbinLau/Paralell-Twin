import CreatorPublicProfile from "@/components/creator-platform/CreatorPublicProfile";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";

export default async function PublicCreatorPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <>
      <Nav />
      <main className="section">
        <CreatorPublicProfile slug={slug} />
      </main>
      <Footer />
    </>
  );
}