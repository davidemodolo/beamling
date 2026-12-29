import type { Metadata } from "next";
import Link from "next/link";
import { OnboardShell } from "@/components/onboard-shell";
import { redirect } from "next/navigation";
import { returnPath } from "@/lib/paths";
import { getPublicShutdown } from "@/lib/server/repo";
import { getCurrentUser } from "@/lib/server/session";
import { isClosed, shutdownDateLabel } from "@/lib/server/shutdown";

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: false } };

const ERRORS: Partial<Record<string, string>> = {
  signups_paused: "New sign-ups are paused for a while. Try again in an hour.",
  signup_not_invited: "This alpha is invite-only. Ask the operator for an invitation.",
  login_rate_limited: "Too many sign-in attempts. Wait a few minutes and try again.",
  auth_unavailable: "Google sign-in is temporarily unavailable. Try again shortly.",
  service_closing: "Beamling is shutting down and no longer accepts new accounts.",
  service_closed: "Beamling has shut down.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const user = await getCurrentUser({ renew: false });
  if (user) redirect("/");
  const params = await searchParams;
  const next = returnPath(params.next);
  const shutdown = await getPublicShutdown().catch(() => null);
  const closed = isClosed(shutdown);
  return (
    <OnboardShell footer>
      <section className="onboard-step" aria-labelledby="login-title">
        <span className="badge badge-brand" style={{ width: "fit-content" }}>Sign in</span>
        <h1 id="login-title">Sign in to ask.</h1>
        <p className="lead">
          Your keys and chats stay behind your Google account. No password to remember.
        </p>
        {shutdown ? (
          <p className="service-notice" role="status" style={{ borderRadius: 8, border: 0 }}>
            {closed
              ? "Beamling has shut down and every account has been deleted. Thank you for using it."
              : `Beamling shuts down on ${shutdownDateLabel(shutdown.scheduledAt)}. New accounts are no longer accepted; existing users can sign in to download their data until then.`}
          </p>
        ) : null}
        {params.error ? (
          <p className="validation-err" role="alert">
            {ERRORS[params.error] ?? "Sign-in did not complete. Try again."}
          </p>
        ) : null}
        {closed ? null : (
          <a className="btn btn-primary btn-lg" href={`/api/auth/login?next=${encodeURIComponent(next)}`}>
            Continue with Google
          </a>
        )}
        <p className="hint">
          Before you start, you will be asked to accept the <Link href="/terms">Terms</Link> and{" "}
          <Link href="/privacy">Privacy notice</Link>. Beamling is for people aged 18 and over. Need help?{" "}
          <Link href="/contact">Contact us</Link>.
        </p>
      </section>
    </OnboardShell>
  );
}
