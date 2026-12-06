import Link from "next/link";
import type { ReactNode } from "react";
import "./landing.css";
import { Mascot } from "@/components/mascot";
import { Icon } from "@/components/ui/icon";
import { AUTHOR_URL, SOURCE_URL } from "@/lib/legal";
import { appUrl } from "@/lib/server/env";
import { LandingDemo } from "./demo";
import { Features } from "./features";
import { FAQ, PRIVACY, STEPS } from "./landing-data";
import { Brand, ProviderPills, SiteFooter } from "./landing-parts";

/** The primary call to action: sign in, then setup or the app. */
function MainCta({ large }: { large?: boolean }) {
  return (
    <Link href="/login" className={`l-btn l-btn-solid${large ? " l-btn-lg" : ""}`}>
      Get started <Icon name="arrow-right" size={large ? 15 : 13} />
    </Link>
  );
}

function SectionHead({ eyebrow, title, children }: { eyebrow: string; title: string; children?: ReactNode }) {
  return (
    <div className="lp-head">
      <span className="l-eyebrow">{eyebrow}</span>
      <h2>{title}</h2>
      {children ? <p>{children}</p> : null}
    </div>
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
          <div className="lp-beam" aria-hidden="true" />
          <div className="lp-container lp-hero-copy">
            <span className="l-eyebrow">Free · open source · your keys</span>
            <h1>
              Answers you can <em>check.</em>
            </h1>
            <p className="lp-lead">An answer engine where every claim links to its source. It runs on your own provider keys.</p>
            <div className="l-cta">
              <MainCta large />
              <a href="#features" className="l-btn l-btn-ghost l-btn-lg">
                See what it does
              </a>
            </div>
          </div>
          <div className="lp-container lp-hero-demo">
            <LandingDemo host={host} />
          </div>
        </section>

        <section className="lp-section" id="features">
          <div className="lp-container">
            <SectionHead eyebrow="Features" title="Search like a researcher.">
              Quiet interface, loud evidence.
            </SectionHead>
            <Features />
          </div>
        </section>

        <section className="lp-section" id="how">
          <div className="lp-container">
            <SectionHead eyebrow="How it works" title="Ready in three steps." />
            <ol className="lp-steps">
              {STEPS.map((step, index) => (
                <li key={step.title}>
                  <span className="lp-step-num">{index + 1}</span>
                  <h3>{step.title}</h3>
                  <p>{step.body}</p>
                  {index === 1 ? <ProviderPills /> : null}
                </li>
              ))}
            </ol>
            <div className="l-cta lp-section-cta">
              <MainCta large />
              <span className="lp-note">Requests go straight to your providers.</span>
            </div>
          </div>
        </section>

        <section className="lp-section" id="privacy">
          <div className="lp-container">
            <SectionHead eyebrow="Privacy" title="Private by default." />
            <div className="lp-privacy">
              {PRIVACY.map((item) => (
                <article key={item.title}>
                  <span className="lp-privacy-icon">
                    <Icon name={item.icon} size={16} />
                  </span>
                  <h3>{item.title}</h3>
                  <p>{item.body}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="lp-section" id="faq">
          <div className="lp-container lp-faq">
            <SectionHead eyebrow="FAQ" title="Good questions.">
              More in the <a href={SOURCE_URL}>source</a>, or <Link href="/contact">get in touch</Link>.
            </SectionHead>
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
            <div className="lp-final-inner">
              <div className="lp-final-mark" aria-hidden="true">
                <Mascot expression="happy" beams={false} label="" style={{ width: "100%" }} />
              </div>
              <h2>Ask your first question.</h2>
              <p>Free, open source, on your keys.</p>
              <div className="l-cta">
                <MainCta large />
              </div>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
