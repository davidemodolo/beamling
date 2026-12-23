import type { Metadata } from "next";
import { FAQ } from "@/components/site/site-data";
import { PageHead, SiteShell } from "@/components/site/site-shell";

export const metadata: Metadata = {
  title: "Questions",
  description: "Price, keys, models, data and limits: short answers.",
  alternates: { canonical: "/faq" },
};

export default function FaqPage() {
  return (
    <SiteShell>
      <PageHead title="Questions" intro="Short answers to the common ones." />
      <section className="w faq">
        {FAQ.map((item, i) => (
          <details key={item.q} open={i === 0}>
            <summary>{item.q}</summary>
            <p>{item.a}</p>
          </details>
        ))}
      </section>
    </SiteShell>
  );
}
