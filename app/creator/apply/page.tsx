import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import CreatorApplicationForm from "@/components/creator-platform/CreatorApplicationForm";

export default function CreatorApplyPage() {
  return (
    <>
      <Nav />
      <main className="container section">
        <div className="kicker">Founding creator application</div>
        <h2>Start with your Creator identity.</h2>
        <p className="sectionIntro">Applications are saved to your account for review. After identity verification and account linking, you can create and publish your Creator profile.</p>
        <CreatorApplicationForm />
      </main>
      <Footer />
    </>
  );
}
