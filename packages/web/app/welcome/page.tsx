import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { OnboardShell } from "@/components/onboard-shell";
import { TermsAcceptance } from "@/components/terms-acceptance";
import { LEGAL_LAST_UPDATED, LEGAL_VERSION, MINIMUM_AGE, UNACCEPTED_ACCOUNT_DAYS } from "@/lib/legal";
import { getCurrentUser } from "@/lib/server/session";

export const metadata: Metadata = { title: "Terms", robots: { index: false, follow: false } };

const NEXT_PATH = /^\/(onboarding|search|chat\/[0-9a-f-]{36})?$/i;

export default async function WelcomePage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const params = await searchParams;
  const next = params.next && NEXT_PATH.test(params.next) ? params.next : "/";
  const user = await getCurrentUser({ renew: false });
  if (!user) redirect(`/login?next=${encodeURIComponent(next)}`);
  if (user.termsVersion === LEGAL_VERSION) redirect(next);
  const updated = user.termsVersion !== null;
  // A new account sees setup once, right after accepting; it can skip it.
  const after = updated ? next : "/onboarding";
  return (
    <OnboardShell footer>
        <section className="onboard-step" aria-labelledby="welcome-title">
          <span className="badge badge-brand" style={{ width: "fit-content" }}>
            {updated ? "Updated terms" : "Before you start"}
          </span>
          <h1 id="welcome-title">{updated ? "Our terms have changed." : "A few things to agree on."}</h1>
          <p className="lead">
            {updated
              ? `The terms and privacy notice were updated on ${LEGAL_LAST_UPDATED}. Review them and accept to keep using Beamling.`
              : "Beamling is free, open source and runs on your own keys."}
          </p>
          <ul className="hint" style={{ display: "grid", gap: 6, paddingLeft: 18 }}>
            <li>Answers are AI-generated and can be wrong. Check the sources.</li>
            <li>You are responsible for your provider keys, their terms and what they charge.</li>
            <li>Your chats and keys are encrypted. Export or delete everything at any time.</li>
          </ul>
          <TermsAcceptance version={LEGAL_VERSION} next={after} minimumAge={MINIMUM_AGE} />
          <p className="hint">
            {updated ? (
              <>
                Don&apos;t want to continue? <a href="/api/account/export">Download your data</a> and{" "}
                <Link href="/contact">write to us</Link> to delete your account.
              </>
            ) : (
              <>
                Don&apos;t want to continue? Sign out: accounts that never accept are deleted after{" "}
                {UNACCEPTED_ACCOUNT_DAYS} days. Questions? <Link href="/contact">Contact us</Link>.
              </>
            )}
          </p>
        </section>
    </OnboardShell>
  );
}
