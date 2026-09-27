import Link from "next/link";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import { PRODUCT_BRAND } from "@/lib/productBrand";

export default function HomePage() {
  return (
    <>
      <Nav />
      <main>
        <section className="container hero">
          <div className="kicker">Human identity · AI continuity</div>
          <h1>She logs off. The relationship doesn’t.</h1>
          <p className="lead">Creators stay real. Their authorised Twin keeps the conversation, memory and presence alive when they step away.</p>
          <div className="ctaRow">
            <Link className="button primary" href="/creator/apply">Become a founding creator</Link>
            <Link className="button secondary" href="/chat/emma">View prototype chat</Link>
          </div>
          <div className="grid">
            <div className="card"><h3>Sometimes human. Sometimes Twin.</h3><p>Subscribers know both exist. The handoff can stay mysterious without hiding consent.</p></div>
            <div className="card"><h3>One continuous memory.</h3><p>Human and Twin share one relationship brain so conversations do not fracture when the mode changes.</p></div>
            <div className="card"><h3>More than one self.</h3><p>Creators can build authorised parallel personas such as Real Me, Midnight Me and Parallel Me.</p></div>
          </div>
        </section>

        <section className="container section">
          <h2>A real person, extended by AI.</h2>
          <p className="sectionIntro">{PRODUCT_BRAND} is not a dating app and not a generic chatbot. It is a creator relationship platform where AI provides availability while the creator remains the source of identity, boundaries and reality.</p>
          <div className="steps">
            <div className="step"><div className="stepNum">1</div><div><strong>Creator defines the Twin.</strong><div className="notice">Personality, boundaries, tone, voice permissions and parallel personas.</div></div></div>
            <div className="step"><div className="stepNum">2</div><div><strong>Subscribers connect.</strong><div className="notice">They know the creator and Twin may both participate in the relationship.</div></div></div>
            <div className="step"><div className="stepNum">3</div><div><strong>The handoff becomes the hook.</strong><div className="notice">Human presence stays scarce and meaningful; the Twin keeps continuity while offline.</div></div></div>
          </div>
        </section>

        <section className="container section">
          <div className="quote">“Blur the experience, never blur the consent.”</div>
          <p className="sectionIntro">Mystery comes from when the handoff happens, which persona appears, what is remembered and when the real creator steps back in — not from hiding that AI exists.</p>
        </section>

        <section className="container section">
          <h2>Built for creators first.</h2>
          <div className="grid">
            <div className="card"><h3>Twin earnings</h3><p>Subscriptions, premium personas, voice access and future creator interactions can keep earning while the creator is offline.</p></div>
            <div className="card"><h3>Creator control</h3><p>Voice consent, persona rules, sensitive-topic handoff and the ability to pause or withdraw Twin permissions.</p></div>
            <div className="card"><h3>Relationship intelligence</h3><p>The Twin learns both the creator’s authorised style and the subscriber’s preferred relationship pace.</p></div>
          </div>
          <div className="ctaRow"><Link className="button primary" href="/creator/apply">Join the founding creator waitlist</Link><Link className="button secondary" href="/discover">Discover Creators</Link></div>
        </section>
      </main>
      <Footer />
    </>
  );
}
