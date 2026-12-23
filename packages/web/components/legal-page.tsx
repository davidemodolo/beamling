import type { ReactNode } from "react";
import { PageHead, SiteShell } from "@/components/site/site-shell";
import { LEGAL_LAST_UPDATED } from "@/lib/legal";

/** A legal or service page on the public site. */
export function LegalPage({ title, intro, children }: { title: string; intro?: string; children: ReactNode }) {
  return (
    <SiteShell>
      <PageHead title={title} />
      <LegalText intro={intro}>{children}</LegalText>
    </SiteShell>
  );
}

export function LegalText({ intro, children }: { intro?: string; children: ReactNode }) {
  return (
    <div className="legal">
      <p className="updated">Alpha · last updated {LEGAL_LAST_UPDATED}</p>
      {intro ? <p>{intro}</p> : null}
      {children}
    </div>
  );
}
