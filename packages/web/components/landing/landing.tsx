import Link from "next/link";
import type { ReactNode } from "react";
import "./landing.css";
import { Mascot } from "@/components/mascot";
import { Icon } from "@/components/ui/icon";
import { AUTHOR_URL, SOURCE_URL } from "@/lib/legal";
import { appUrl } from "@/lib/server/env";
import { LandingDemo } from "./demo";
import { FAQ, FEATURES, PRIVACY, STEPS } from "./landing-data";
import { Brand, SiteFooter } from "./landing-parts";
import { Spotlights } from "./spotlights";

/** The primary call to action: sign in, then setup or the app. */
function MainCta() {
  return (
    <Link href="/login" className="l-btn l-btn-solid">
      Get started <Icon name="arrow-right" size={14} />
    </Link>
  );
}

/** A section with a large heading and an optional one-line intro. */
function Section({ id, title, intro, children }: { id: string; title: string; intro?: string; children: ReactNode }) {
  return (
    <section className="lp-section" id={id} aria-labelledby={`${id}-title`}>
      <div className="lp-container">
        <header className="lp-head">
          <h2 id={`${id}-title`}>{title}</h2>
          {intro ? <p>{intro}</p> : null}
        </header>
        {children}
      </div>
    </section>
  );
}

export function Landing() {
  const host = new URL(appUrl()).host;
  return (
    <div className="lp">
      <nav className="lp-nav" aria-label="Main">
        <div className="lp-container l-nav-row">
          <Brand />
          <div className="l-links">
            <a href="#features">Features</a>
            <a href="#how">How it works</a>
            <a href="#privacy">Privacy</a>
            <a href="#faq">FAQ</a>
            <a href={AUTHOR_URL} target="_blank" rel="noopener noreferrer">
              Get in touch
            </a>
          </div>
          <div className="l-actions">
            <Link href="/login" className="l-btn l-btn-ghost">
              Sign in
            </Link>
            <MainCta />
          </div>
        </div>
      </nav>

      <main>
        <section className="lp-hero">
          <div className="lp-container">
            <h1>
              Search the web, get an answer, <span>and see the source behind every sentence.</span>
            </h1>
            <p className="lp-lead">Free and open source. It runs on your own model and search keys.</p>
            <div className="l-cta">
              <MainCta />
              <a href={SOURCE_URL} className="l-btn l-btn-ghost">
                <Icon name="github" size={14} /> Source code
              </a>
            </div>
            <div className="lp-hero-demo">
              <LandingDemo host={host} />
            </div>
          </div>
        </section>

        <Section id="features" title="Answers you can check" intro="Built around one idea: you should see where every sentence comes from.">
          <Spotlights />
          <ul className="lp-grid">
            {FEATURES.map((item) => (
              <li key={item.title}>
                <Icon name={item.icon} size={16} />
                <strong>{item.title}</strong>
                <span>{item.body}</span>
              </li>
            ))}
          </ul>
        </Section>

        <Section id="how" title="Three steps to start" intro="No subscription and no card. You bring the keys.">
          <ol className="lp-steps">
            {STEPS.map((step, index) => (
              <li key={step.title}>
                <span className="lp-step-n">{String(index + 1).padStart(2, "0")}</span>
                <strong>{step.title}</strong>
                <span>{step.body}</span>
              </li>
            ))}
          </ol>
        </Section>

        <section className="lp-section" id="privacy" aria-labelledby="privacy-title">
          <div className="lp-container">
            <div className="lp-panel">
              <header className="lp-head">
                <h2 id="privacy-title">Your data stays yours</h2>
                <p>
                  Details in the <Link href="/privacy">privacy notice</Link> and the list of <Link href="/subprocessors">data processors</Link>.
                </p>
              </header>
              <ul className="lp-grid lp-grid-tight">
                {PRIVACY.map((item) => (
                  <li key={item.title}>
                    <Icon name={item.icon} size={16} />
                    <strong>{item.title}</strong>
                    <span>{item.body}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        <section className="lp-section" id="faq" aria-labelledby="faq-title">
          <div className="lp-container lp-split">
            <header className="lp-head">
              <h2 id="faq-title">Questions</h2>
              <p>
                More in the <a href={SOURCE_URL}>source</a>, or <Link href="/contact">get in touch</Link>.
              </p>
            </header>
            <div className="lp-faq-list">
              {FAQ.map((item) => (
                <details key={item.q}>
                  <summary>
                    {item.q}
                    <Icon name="plus" size={14} />
                  </summary>
                  <p>{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="lp-final">
          <div className="lp-container">
            <div className="lp-final-box">
              <span className="lp-final-mark" aria-hidden="true">
                <Mascot expression="happy" beams={false} label="" style={{ width: "100%" }} />
              </span>
              <h2>Ask your first question.</h2>
              <p>Free, open source, on your own keys.</p>
              <div className="l-cta">
                <MainCta />
                <a href={SOURCE_URL} className="l-btn l-btn-ghost">
                  <Icon name="github" size={14} /> Source code
                </a>
              </div>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
