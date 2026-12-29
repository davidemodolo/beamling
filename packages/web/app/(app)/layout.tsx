import type { Viewport } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ChatShell } from "@/components/chat-shell";
import { LEGAL_VERSION } from "@/lib/legal";
import { returnPath } from "@/lib/paths";
import { pageUser, requirePageUser } from "@/lib/server/page-auth";
import { alignDefaults, getShutdown } from "@/lib/server/repo";
import { shutdownDateLabel } from "@/lib/server/shutdown";

/** The browser bar matches the dark app, or the green home. */
export async function generateViewport(): Promise<Viewport> {
  return { themeColor: (await pageUser()) ? "#06180F" : "#5EE6A0" };
}

/**
 * The app's pages. Signed in, the shell stays mounted between them. Signed out, `/` is the public
 * home, /search keeps the question, and the others send the visitor to sign in.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [user, requestHeaders] = await Promise.all([pageUser(), headers()]);
  const path = returnPath(requestHeaders.get("x-page-path"));
  if (!user) {
    // Only these two have a signed-out view. The others go to sign in before their loading screen,
    // which needs an account, is rendered.
    if (path !== "/" && path !== "/search") await requirePageUser(path);
    return children;
  }
  if (user.termsVersion !== LEGAL_VERSION) redirect(`/welcome?next=${encodeURIComponent(path)}`);
  // Setup can be skipped: without keys the app opens and asks for them when a question is sent.
  const [, shutdown] = await Promise.all([alignDefaults(user.id), getShutdown()]);
  const notice = shutdown
    ? `Beamling shuts down on ${shutdownDateLabel(shutdown.scheduledAt)}. Every account and its data will then be deleted.`
    : undefined;
  return <ChatShell notice={notice}>{children}</ChatShell>;
}
