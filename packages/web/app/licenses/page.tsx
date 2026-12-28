import type { Metadata } from "next";
import licenseData from "@/lib/generated/licenses.json";
import { PageHead, SiteShell } from "@/components/site/site-shell";
import { SOURCE_URL, VOICE_SOURCE_URL } from "@/lib/legal";

export const metadata: Metadata = { title: "Open-source licenses" };

const groups = [...new Set(licenseData.packages.map((entry) => entry.license))].sort();

export default function LicensesPage() {
  return (
    <SiteShell>
      <PageHead title="Open-source licenses" />
      <div className="legal">
        <p className="updated">Generated from the production dependency graph</p>
        <p>
          Beamling is open source under the <a href={`${SOURCE_URL}/blob/main/LICENSE`}>MIT License</a>, except{" "}
          <a href="#voice">voice input</a>: you may use, copy, modify, distribute and sell it, provided the copyright and license notice are kept. The source is at{" "}
          <a href={SOURCE_URL}>{SOURCE_URL.replace("https://", "")}</a>. Beamling also uses the third-party open-source
          packages below, each under its own license.
        </p>
        <p>
          This page lists {licenseData.packages.length} installed production packages, their versions, license,
          project link and copyright notices. CI checks every license against a reviewed allowlist.
        </p>

        <h2 id="voice">Voice input (GPL-3.0-or-later)</h2>
        <p>
          Voice input is under the <a href="/voice/LICENSE.txt">GNU General Public License</a>, version 3 or later. It uses{" "}
          <a href={VOICE_SOURCE_URL}>tinyasr</a> and its models, unmodified, and a worker adapted from its web demo, whose
          source is <a href={`${SOURCE_URL}/tree/main/packages/web/public/voice`}>in the Beamling repository</a>. Silero VAD,
          under the MIT License, detects speech. The <a href="/voice/NOTICE.txt">notice</a> has every part and credit.
        </p>

        <h2>Reviewed policy</h2>
        <p>
          Allowed licenses: {licenseData.policy.allowed.join(", ")}. Each reviewed exception is listed with the
          package it covers.
        </p>
        <ul>
          {licenseData.policy.exceptions.map((exception) => (
            <li key={exception.license}>
              <strong>{exception.license}</strong> ({exception.packages.join(", ")}): {exception.reason}
            </li>
          ))}
        </ul>

        {groups.map((license) => {
          const entries = licenseData.packages.filter((entry) => entry.license === license);
          return (
            <section className="license-group" key={license}>
              <h2>
                {license} <span className="license-count">{entries.length}</span>
              </h2>
              <ul className="license-list">
                {entries.map((entry) => (
                  <li className="license-item" key={`${entry.name}-${entry.license}`}>
                    <div className="license-item-head">
                      <span className="license-name">{entry.name}</span>
                      <span className="license-version">{entry.versions.join(", ")}</span>
                      <a href={entry.homepage ?? `https://www.npmjs.com/package/${entry.name}`}>Project</a>
                    </div>
                    {entry.notice ? <p className="license-notice">{entry.notice}</p> : null}
                  </li>
                ))}
              </ul>
            </section>
          );
        })}

        <h2>License texts</h2>
        {licenseData.licenseTexts.map((entry) => (
          <details className="license-text" key={entry.license}>
            <summary>{entry.license}</summary>
            <pre>{entry.text}</pre>
          </details>
        ))}
      </div>
    </SiteShell>
  );
}
