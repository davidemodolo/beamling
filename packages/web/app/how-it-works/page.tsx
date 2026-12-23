import type { Metadata } from "next";
import { Points, Row } from "@/components/site/sections";
import { NEEDS } from "@/components/site/site-data";
import { PageHead, SiteShell } from "@/components/site/site-shell";

export const metadata: Metadata = {
  title: "How it works",
  description: "What happens between your question and an answer with its sources.",
  alternates: { canonical: "/how-it-works" },
};

export default function HowItWorksPage() {
  return (
    <SiteShell>
      <PageHead title="From question to answer" intro="What happens after you press Ask." />
      <div className="w">
        <Row art="ask" title="1. You ask">
          <p>In plain words. Complex questions are fine: that is what it is for.</p>
        </Row>
        <Row art="search" title="2. It searches">
          <p>Your question becomes one or more web searches, run with your search provider.</p>
        </Row>
        <Row art="flow" title="3. It reads and compares">
          <p>It compares what the results say. In Deeper it also opens the pages worth reading in full.</p>
        </Row>
        <Row art="cite" title="4. It answers">
          <p>You get a clear text with numbered sources. Click a number to check where it comes from.</p>
        </Row>
        <Points title="What you need" items={NEEDS} />
      </div>
    </SiteShell>
  );
}
