import type { ReactNode } from "react";
import { LegalFooter } from "./legal-footer";
import { APP_GROUND } from "./site/iso";
import { Sea } from "./site/sea";
import { Wordmark } from "./wordmark";

/** Sign-in, terms and setup: one card standing on the sea. */
export function OnboardShell({ action, footer = false, children }: { action?: ReactNode; footer?: boolean; children: ReactNode }) {
  return (
    <div className="onboard-shell">
      <header className="onboard-top">
        <Wordmark />
        {action}
      </header>
      <main className="onboard-main">{children}</main>
      <Sea className="onboard-sea" sky={APP_GROUND} />
      {footer ? <LegalFooter /> : null}
    </div>
  );
}
