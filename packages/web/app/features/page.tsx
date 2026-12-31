import type { Metadata } from "next";
import { FilterRow } from "@/components/site/filter-row";
import { Points, Row } from "@/components/site/sections";
import { MORE_FEATURES } from "@/components/site/site-data";
import { PageHead, SiteShell } from "@/components/site/site-shell";

export const metadata: Metadata = {
  title: "Features",
  description: "Numbered sources, search filters and three depths of research.",
  alternates: { canonical: "/features" },
};

export default function FeaturesPage() {
  return (
    <SiteShell>
      <PageHead title="Answers you can check" intro="You should be able to see where an answer comes from." />
      <div className="w">
        <Row art="flow" title="More than a list of links">
          <p>A hard question can become several searches. Beamling compares what it finds and writes one answer.</p>
        </Row>
        <Row art="cite" title="Sources you can open">
          <p>Numbers in the answer mark what comes from the web. Click one to see its source, the words it rests on and a link to the page.</p>
        </Row>
        <FilterRow />
        <Row art="deep" title="As deep as you need">
          <p>
            <b>Quick</b> stays near the surface with one search. <b>Deep</b> plans several and writes a report. <b>Deeper</b> keeps
            digging, with up to 60 searches, and opens full pages. Open an answer&apos;s details for model, estimated cost and time.
          </p>
        </Row>
        <Points title="And also" items={MORE_FEATURES} />
      </div>
    </SiteShell>
  );
}
