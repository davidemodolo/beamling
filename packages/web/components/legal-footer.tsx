import Link from "next/link";
import { SOURCE_URL } from "@/lib/legal";
import { LEGAL_PAGES } from "@/lib/site-links";

export function LegalFooter() {
  return (
    <footer className="legal-foot">
      <nav aria-label="Legal and project links">
        <Link href="/privacy">Privacy</Link>
        {LEGAL_PAGES.map(([href, label]) => (
          <Link key={href} href={href}>
            {label}
          </Link>
        ))}
      </nav>
      <span>
        Beamling is open source under the <a href={`${SOURCE_URL}/blob/main/LICENSE`}>MIT License</a>, except{" "}
        <a href="/licenses#voice">voice input</a> (GPL-3.0).
      </span>
    </footer>
  );
}
