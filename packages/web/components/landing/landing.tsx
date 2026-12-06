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

/** The primary call to action: sign in, then setup or the app. */
function MainCta() {
  return (
    <Link href="/login" className="l-btn l-btn-solid">
      Get started <Icon name="arrow-right" size={14} />
    </Link>
  );
}

/** A section: its heading on the left, the content on the right. */
function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="lp-section" id={id} aria-labelledby={`${id}-title`}>
      <div className="lp-container lp-split">
        <h2 id={`${id}-title`}>{title}</h2>
        <div>{children}</div>
      </div>
    </section>
  );
}

function Rows({ items }: { items: { title: string; body: string }[] }) {
  return (
    <dl className="lp-rows">
      {items.map((item) => (
        <div key={item.title}>
          <dt>{item.title}</dt>
          <dd>{item.body}</dd>
        </div>
      ))}
    </dl>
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
            <h1>Beamling searches the web and answers with the sources it used, numbered and one click away.</h1>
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

        <Section id="features" title="What it does">
          <Rows items={FEATURES} />
        </Section>

        <Section id="how" title="How it works">
          <ol className="lp-steps">
            {STEPS.map((step) => (
              <li key={step.title}>
                <strong>{step.title}</strong> {step.body}
              </li>
            ))}
          </ol>
          <div className="l-cta lp-section-cta">
            <MainCta />
          </div>
        </Section>

        <Section id="privacy" title="Privacy">
          <Rows items={PRIVACY} />
          <p className="lp-more">
            Details in the <Link href="/privacy">privacy notice</Link> and the list of <Link href="/subprocessors">data processors</Link>.
          </p>
        </Section>

        <Section id="faq" title="Questions">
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
          <p className="lp-more">
            More in the <a href={SOURCE_URL}>source</a>, or <Link href="/contact">get in touch</Link>.
          </p>
        </Section>

        <section className="lp-final">
          <div className="lp-container lp-final-row">
            <span className="lp-final-mark" aria-hidden="true">
              <Mascot expression="happy" beams={false} label="" style={{ width: "100%" }} />
            </span>
            <p>Ask your first question.</p>
            <MainCta />
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
