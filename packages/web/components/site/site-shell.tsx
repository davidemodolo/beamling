import Link from "next/link";
import type { ReactNode } from "react";
import "./site.css";
import { Mascot } from "@/components/mascot";
import { Icon } from "@/components/ui/icon";
import { AUTHOR_NAME, AUTHOR_URL, SOURCE_URL } from "@/lib/legal";
import { pageUser } from "@/lib/server/page-auth";
import { versionLabel } from "@/lib/version";
import { Sea } from "./sea";
import { SiteLink, WaveStage } from "./wave";

const PAGES = [
  ["/features", "Features"],
  ["/how-it-works", "How it works"],
  ["/privacy", "Privacy"],
  ["/faq", "FAQ"],
] as const;

const LEGAL = [
  ["/terms", "Terms"],
  ["/cookies", "Cookies"],
  ["/subprocessors", "Data processors"],
  ["/security", "Security"],
  ["/contact", "Contact"],
  ["/licenses", "Licenses"],
] as const;

/** The public site around a page: star bar, navigation, page and footer. */
export async function SiteShell({ children }: { children: ReactNode }) {
  // Public pages must stay up without the database: treat a failure as signed out.
  const signedIn = !!(await pageUser().catch(() => null));
  const start = signedIn ? { href: "/", label: "Open Beamling" } : { href: "/login", label: "Get started" };
  return (
    <div className="site">
      <header id="site-top">
        <div className="star">
          <span className="star-t">Beamling is free and open source</span>
          <a className="star-b" href={SOURCE_URL} target="_blank" rel="noopener noreferrer">
            <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
              <path d="M12 2.6l2.9 6 6.5.9-4.7 4.6 1.1 6.5L12 17.5l-5.8 3.1 1.1-6.5L2.6 9.5l6.5-.9z" />
            </svg>
            Star us on GitHub
          </a>
          <a className="star-in" href={AUTHOR_URL} target="_blank" rel="noopener noreferrer">
            <span>or reach me on</span>
            <Icon name="linkedin" size={20} />
            <span>LinkedIn</span>
          </a>
        </div>
        <nav aria-label="Main">
          {signedIn ? (
            <Link href="/" className="logo" aria-label="Beamling home">
              <Logo />
            </Link>
          ) : (
            <SiteLink href="/" className="logo" aria-label="Beamling home" aria-current={undefined}>
              <Logo />
            </SiteLink>
          )}
          <div className="links">
            {PAGES.map(([href, label]) => (
              <SiteLink key={href} href={href}>
                {label}
              </SiteLink>
            ))}
          </div>
          <Link className="s-btn s-btn-sm" href={start.href}>
            {start.label}
          </Link>
        </nav>
      </header>
      <div id="site-live">
        <main id="main">{children}</main>
        <footer>
          <div className="w">
            <div className="f-end">
              <div>
                <h2>Ask your first question.</h2>
                <p>Free, on your own keys.</p>
              </div>
              <Link className="s-btn s-btn-mint" href={start.href}>
                {start.label}
              </Link>
            </div>
            <div className="f-links">
              {[...PAGES, ...LEGAL].map(([href, label]) => (
                <SiteLink key={href} href={href}>
                  {label}
                </SiteLink>
              ))}
              <a href={SOURCE_URL}>
                <Icon name="github" size={16} /> Source code
              </a>
            </div>
            <p className="f-base">
              Made by{" "}
              <a href={AUTHOR_URL} target="_blank" rel="noopener noreferrer">
                {AUTHOR_NAME}
              </a>
              . Open source, MIT licensed. {versionLabel()}
            </p>
          </div>
        </footer>
      </div>
      <WaveStage />
    </div>
  );
}

function Logo() {
  return (
    <>
      <span aria-hidden="true">
        <Mascot label="" />
      </span>
      Beamling
    </>
  );
}

/** Title of an inner page, closed by a strip of the sea. */
export function PageHead({ title, intro }: { title: string; intro?: string }) {
  return (
    <header className="head">
      <Sea className="strip" ground="#ecfbf3" />
      <div className="w">
        <h1>{title}</h1>
        {intro ? <p>{intro}</p> : null}
      </div>
    </header>
  );
}
