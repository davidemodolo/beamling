import Link from "next/link";
import { Mascot } from "@/components/mascot";
import { Icon } from "@/components/ui/icon";
import { AUTHOR_NAME, AUTHOR_URL, SOURCE_URL } from "@/lib/legal";
import { versionLabel } from "@/lib/version";

export function Brand() {
  return (
    <Link href="/" className="l-brand" aria-label="Beamling home">
      <span className="l-brand-mark" aria-hidden="true">
        <Mascot expression="curious" beams={false} label="" style={{ width: 24 }} />
      </span>
      Beamling
    </Link>
  );
}

export function SiteFooter() {
  return (
    <footer className="l-footer">
      <div className="lp-container l-footer-grid">
        <div className="l-footer-brand">
          <Brand />
          <p>
            Made by{" "}
            <a href={AUTHOR_URL} target="_blank" rel="noopener noreferrer">
              {AUTHOR_NAME}
            </a>
            . Get in touch on LinkedIn.
          </p>
        </div>
        <div>
          <h3>Product</h3>
          <a href="#features">Features</a>
          <a href="#how">How it works</a>
          <a href="#privacy">Privacy</a>
          <a href="#faq">FAQ</a>
          <a href={SOURCE_URL} className="l-footer-icon-link">
            <Icon name="github" size={13} /> Source code
          </a>
        </div>
        <div>
          <h3>Trust</h3>
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          <Link href="/cookies">Cookies</Link>
          <Link href="/subprocessors">Data processors</Link>
          <Link href="/security">Security</Link>
          <Link href="/status">Status</Link>
          <Link href="/contact">Contact</Link>
          <Link href="/licenses">Licenses</Link>
        </div>
      </div>
      <div className="lp-container l-footer-base">
        <span>© 2026 Beamling</span>
        <span className="l-footer-note">
          <Icon name="github" size={11} /> Open source, MIT licensed
        </span>
        <span>{versionLabel()}</span>
      </div>
    </footer>
  );
}
