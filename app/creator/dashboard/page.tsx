import Link from "next/link";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";

export default function CreatorDashboardPage() {
  return (
    <>
      <Nav />
      <main className="container section">
        <div className="badge"><span className="statusDot" /> Twin online</div>
        <h2>Creator dashboard</h2>
        <p className="sectionIntro">Prototype only. These cards show the future dashboard structure.</p>
        <div className="dashboardGrid">
          <div className="card"><div className="notice">Twin earnings</div><div className="metric">A$186.40</div><p>Illustrative overnight earnings.</p></div>
          <div className="card"><div className="notice">Pending human replies</div><div className="metric">3</div><p>Sensitive or reality-based questions deferred to you.</p></div>
          <div className="card"><h3>Active persona</h3><p>Real Me · Mystery 42 · Initiative 68 · Warmth 81</p></div>
          <div className="card"><h3>Next build</h3><p>Persona Studio, Voice permissions, Human/Twin handoff summary and real subscriber data.</p></div>
        </div>
        <div className="ctaRow"><Link className="button primary" href="/creator/brain">Relationship Brain</Link></div>
      </main>
      <Footer />
    </>
  );
}
