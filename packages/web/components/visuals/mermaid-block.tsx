"use client";

import { useEffect, useId, useState } from "react";
import { VISUAL_LIMITS } from "@/lib/visuals";
import { CodeBlock } from "./code-block";
import { VisualError } from "./visual-error";

type Renderer = (id: string, source: string) => Promise<string>;

let loading: Promise<Renderer> | null = null;

/**
 * Mermaid and DOMPurify load only when an answer has a diagram. Strictest security level, SVG
 * labels only and no click handlers; the SVG is sanitized again before it is inserted. The CSP blocks
 * any remote URL a diagram might reference.
 */
function loadRenderer(): Promise<Renderer> {
  loading ??= Promise.all([import("mermaid"), import("dompurify")]).then(([{ default: mermaid }, { default: DOMPurify }]) => {
    const css = getComputedStyle(document.documentElement);
    const token = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: "stricter",
      suppressErrorRendering: true,
      maxTextSize: VISUAL_LIMITS.blockChars,
      maxEdges: 200,
      // Natural size, scrolled sideways when wider than the answer, so labels stay readable on a phone.
      ...Object.fromEntries(
        ["flowchart", "sequence", "timeline", "mindmap", "gantt", "er", "state", "class", "journey", "pie", "quadrantChart", "xyChart", "sankey"].map((name) => [name, { useMaxWidth: false }]),
      ),
      theme: "base",
      fontFamily: "Gabarito, ui-sans-serif, system-ui, sans-serif",
      themeVariables: {
        darkMode: true,
        background: token("--surface", "#0b2517"),
        primaryColor: token("--raised", "#174029"),
        primaryTextColor: token("--text", "#eafff3"),
        primaryBorderColor: token("--brand-text", "#8ff2bf"),
        secondaryColor: token("--surface-2", "#0f2f1e"),
        tertiaryColor: token("--surface", "#0b2517"),
        lineColor: token("--muted", "#a9d8bf"),
        textColor: token("--text", "#eafff3"),
        mainBkg: token("--raised", "#174029"),
        nodeBorder: token("--brand-text", "#8ff2bf"),
        clusterBkg: token("--surface-2", "#0f2f1e"),
        clusterBorder: token("--line-strong", "#33755a"),
        noteBkgColor: token("--surface-2", "#0f2f1e"),
        noteTextColor: token("--text", "#eafff3"),
        noteBorderColor: token("--line-strong", "#33755a"),
        edgeLabelBackground: token("--surface", "#0b2517"),
        fontSize: "14px",
      },
    });
    return async (id: string, source: string) => {
      const { svg } = await mermaid.render(id, source);
      return DOMPurify.sanitize(svg, {
        USE_PROFILES: { svg: true, svgFilters: true },
        ADD_TAGS: ["style"],
        FORBID_TAGS: ["foreignObject", "a", "script", "image", "use"],
        FORBID_ATTR: ["href", "xlink:href"],
      });
    };
  }).catch((error: unknown) => {
    // A failed download must not stay cached: the next diagram tries again.
    loading = null;
    throw error;
  });
  return loading;
}

type State = { status: "drawing" } | { status: "done"; svg: string } | { status: "failed" };

/** A ```mermaid block drawn as a diagram; on any error, a collapsed error with the source inside. */
export function MermaidBlock({ source }: { source: string }) {
  const id = `mmd-${useId().replace(/[^a-zA-Z0-9-]/g, "")}`;
  const [state, setState] = useState<{ source: string; value: State } | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadRenderer()
      .then((render) => render(id, source))
      .then(
        (svg) => !cancelled && setState({ source, value: svg ? { status: "done", svg } : { status: "failed" } }),
        () => !cancelled && setState({ source, value: { status: "failed" } }),
      );
    return () => {
      cancelled = true;
      // Mermaid leaves a measuring node behind when a render fails.
      document.getElementById(`d${id}`)?.remove();
    };
  }, [id, source]);

  const value: State = state?.source === source ? state.value : { status: "drawing" };
  if (value.status === "failed") return <VisualError code={source} language="mermaid" detail="The diagram could not be drawn." />;
  if (value.status === "drawing") return <div className="visual visual-pending">Drawing…</div>;
  return (
    <figure className="visual diagram">
      {/* Sanitized SVG from Mermaid in strict mode, see loadRenderer. */}
      <div className="diagram-svg" role="img" aria-label="Diagram" tabIndex={0} dangerouslySetInnerHTML={{ __html: value.svg }} />
      <details className="visual-data">
        <summary>Source</summary>
        <CodeBlock code={source} language="mermaid" />
      </details>
    </figure>
  );
}
