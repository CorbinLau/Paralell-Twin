import Nav from "@/components/Nav";
import Footer from "@/components/Footer";

export default function CreatorApplyPage() {
  return (
    <>
      <Nav />
      <main className="container section">
        <div className="kicker">Founding creator application</div>
        <h2>Build your first authorised Twin.</h2>
        <p className="sectionIntro">This v0.1 form is front-end only. In the next build we will connect it to the database and creator onboarding workflow.</p>
        <form className="form">
          <label>Creator name<input name="creatorName" placeholder="Emma" /></label>
          <label>Email<input name="email" type="email" placeholder="you@example.com" /></label>
          <label>Main social profile<input name="social" placeholder="https://instagram.com/..." /></label>
          <label>Audience size<select name="audience"><option>Under 5k</option><option>5k–20k</option><option>20k–100k</option><option>100k+</option></select></label>
          <label>Content category<input name="category" placeholder="Music, fitness, lifestyle, gaming..." /></label>
          <label>Do followers already DM you?<select name="dms"><option>Yes, frequently</option><option>Sometimes</option><option>Rarely</option></select></label>
          <label>Would you consider authorising an AI Twin?<select name="twin"><option>Yes</option><option>Maybe — I want to understand it first</option><option>No</option></select></label>
          <label>Would you consider recording a Voice Twin?<select name="voice"><option>Yes</option><option>Maybe</option><option>No</option></select></label>
          <label>What would make this useful to you?<textarea name="notes" placeholder="Tell us what you would want your Twin to do — and what it should never do." /></label>
          <button className="button primary" type="button">Submit interest (demo)</button>
          <p className="notice">No data is submitted yet. Database connection comes in Phase 2.</p>
        </form>
      </main>
      <Footer />
    </>
  );
}
