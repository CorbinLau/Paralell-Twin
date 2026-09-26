import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import CreatorApplicationForm from "@/components/creator-platform/CreatorApplicationForm";
import styles from "@/components/creator-platform/platform.module.css";

export default function CreatorApplyPage() {
  return (
    <>
      <Nav />
      <main className={`container section ${styles.applicationPage}`}>
        <header className={styles.applicationHero}>
          <div className="kicker">Founding Creator program</div>
          <h1>A closer place for your community.</h1>
          <p className="sectionIntro">
            Build a profile that sounds like you, continue conversations with your community, and share the everyday moments you choose.
          </p>
          <p className={styles.muted}>
            This early program is for Creators with a public presence who want a more direct, opt-in relationship with their audience.
          </p>
        </header>

        <section className={styles.applicationHighlights} aria-label="What Creator tools offer">
          <article className={styles.applicationHighlight}>
            <span>01</span>
            <h2>Your voice, your profile</h2>
            <p>Choose your introduction, presence, and which moments are public or for subscribers.</p>
          </article>
          <article className={styles.applicationHighlight}>
            <span>02</span>
            <h2>A relationship, not a feed</h2>
            <p>Give conversations room to continue, with shared context that belongs to each relationship.</p>
          </article>
          <article className={styles.applicationHighlight}>
            <span>03</span>
            <h2>One clear Creator Treat</h2>
            <p>Set a single monthly relationship offer and write its invitation in your own words.</p>
          </article>
        </section>

        <section className={styles.applicationSteps} aria-labelledby="application-steps-heading">
          <div>
            <div className="kicker">What happens after you apply</div>
            <h2 id="application-steps-heading">You stay in control of the next step.</h2>
          </div>
          <ol>
            <li><strong>Apply.</strong> Your answers are saved to your signed-in account.</li>
            <li><strong>We review.</strong> A team member checks the application and verifies your identity.</li>
            <li><strong>Your account is linked.</strong> Creator tools are enabled only after that review.</li>
            <li><strong>You choose what to publish.</strong> Applying does not claim a name or publish anything.</li>
          </ol>
        </section>

        <CreatorApplicationForm />
      </main>
      <Footer />
    </>
  );
}