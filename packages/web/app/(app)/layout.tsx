import type { Viewport } from "next";
import { redirect } from "next/navigation";
import { ChatShell } from "@/components/chat-shell";
import { LEGAL_VERSION } from "@/lib/legal";
import { pageUser } from "@/lib/server/page-auth";
import { alignDefaults, getShutdown } from "@/lib/server/repo";
import { shutdownDateLabel } from "@/lib/server/shutdown";

/** The browser bar matches the dark app, or the green home. */
export async function generateViewport(): Promise<Viewport> {
  return { themeColor: (await pageUser()) ? "#06180F" : "#5EE6A0" };
}

/**
 * `/` and `/chat/:id`. Signed in, both are the app, so the shell stays mounted between them.
 * Signed out, `/` is the public home and a conversation URL sends the visitor to sign in.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await pageUser();
  if (!user) return children;
  if (user.termsVersion !== LEGAL_VERSION) redirect("/welcome");
  // Setup can be skipped: without keys the app opens and asks for them when a question is sent.
  const [, shutdown] = await Promise.all([alignDefaults(user.id), getShutdown()]);
  const notice = shutdown
    ? `Beamling shuts down on ${shutdownDateLabel(shutdown.scheduledAt)}. Every account and its data will then be deleted.`
    : undefined;
  return <ChatShell notice={notice}>{children}</ChatShell>;
}
