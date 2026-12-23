import type { Metadata } from "next";
import { FilterRow } from "@/components/site/filter-row";
import { Points, Row } from "@/components/site/sections";
import { MORE_FEATURES } from "@/components/site/site-data";
import { PageHead, SiteShell } from "@/components/site/site-shell";

export const metadata: Metadata = {
  title: "Features",
  description: "Numbered citations, search filters and three depths of research.",
  alternates: { canonical: "/features" },
};

export default function FeaturesPage() {
  return (
    <SiteShell>
      <PageHead title="Answers you can check" intro="You should always see where a sentence comes from." />
      <div className="w">
        <Row art="flow" title="More than a list of links">
          <p>A hard question becomes several searches. Beamling compares what it finds and tells you where each part came from.</p>
        </Row>
        <Row art="cite" title="Every claim has its source">
          <p>Answers carry numbered citations. Click one and the page it came from opens beside the answer.</p>
        </Row>
        <FilterRow />
        <Row art="deep" title="As deep as you need">
          <p>
            <b>Quick</b> stays near the surface with one search. <b>Deep</b> plans a report. <b>Deeper</b> keeps digging, with up to 60
            searches. Model, searches, cost and time show under every answer.
          </p>
        </Row>
        <Points title="And also" items={MORE_FEATURES} />
      </div>
    </SiteShell>
  );
}
