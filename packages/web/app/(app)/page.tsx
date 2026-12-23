import type { Metadata } from "next";
import { ChatView } from "@/components/chat-view";
import { Hero } from "@/components/site/hero";
import { SiteShell } from "@/components/site/site-shell";
import { pageUser } from "@/lib/server/page-auth";

export async function generateMetadata(): Promise<Metadata> {
  if (await pageUser()) return { title: "New question", robots: { index: false, follow: false } };
  return {
    title: { absolute: "Ask. Check. Trust. Beamling." },
    description: "An open-source answer engine on your own keys. Answers come with numbered sources.",
    alternates: { canonical: "/" },
    openGraph: { url: "/" },
  };
}

/** Signed in: the app. Signed out: the site's home, which signing out is the only way back to. */
export default async function HomePage() {
  if (await pageUser()) return <ChatView />;
  return (
    <SiteShell>
      <Hero />
    </SiteShell>
  );
}
