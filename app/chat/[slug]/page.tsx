import Nav from "@/components/Nav";
import Footer from "@/components/Footer";

export default function ChatPrototypePage() {
  return (
    <>
      <Nav />
      <main className="container section">
        <div className="kicker">Prototype conversation</div>
        <h2>Mystery handoff</h2>
        <p className="sectionIntro">The subscriber knows a Twin may participate. The interface stays soft rather than labeling every line like a support bot.</p>
        <div className="chatShell">
          <div className="chatHeader"><strong>Emma</strong><span className="badge"><span className="statusDot" /> Presence active</span></div>
          <div className="messages">
            <div className="bubble them">You said your interview was today. How did it go?</div>
            <div className="bubble me">Actually really well. I think I got it 😅</div>
            <div className="bubble them">I had a feeling you would. You sounded more ready than you thought.</div>
            <div className="bubble me">Wait… is this you or your Twin?</div>
            <div className="bubble them">You know both of us can be here. Do you really want me to spoil the mystery?</div>
          </div>
          <div className="chatInput"><input placeholder="Message Emma…" /><button className="button primary">Send</button></div>
        </div>
        <p className="notice">Production rule: subscribers must have a clear way to check current mode. Mystery comes from timing, not hidden consent.</p>
      </main>
      <Footer />
    </>
  );
}
