"use client";

import { useEffect, useId, useRef, useState } from "react";
import { sanitizeMermaidSvg } from "@/lib/ecosystem/sanitize-mermaid-svg";

type Props = {
  chart: string;
  className?: string;
  ariaLabel?: string;
};

export function MermaidDiagram({ chart, className, ariaLabel }: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const baseId = useId().replace(/:/g, "");
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function render() {
      try {
        const mermaid = (await import("mermaid")).default;
        mermaid.initialize({
          startOnLoad: false,
          theme: "default",
          securityLevel: "strict",
          flowchart: { curve: "basis", htmlLabels: true },
          themeVariables: {
            fontFamily: "inherit",
            primaryColor: "#FFFFFF",
            primaryTextColor: "#1A1B19",
            primaryBorderColor: "#C6C7C1",
            lineColor: "#6D6F68",
            secondaryColor: "#F1F1F3",
            tertiaryColor: "#F8F8F9",
            clusterBkg: "#F8F8F9",
            clusterBorder: "#E4E4E7",
            titleColor: "#565851",
            edgeLabelBackground: "#FFFFFF",
          },
        });
        const id = `mermaid-${baseId}`;
        const { svg: rendered } = await mermaid.render(id, chart);
        const sanitized = sanitizeMermaidSvg(rendered);
        if (!cancelled) setSvg(sanitized);
      } catch (e) {
        if (!cancelled) {
          setError(
            e instanceof Error ? e.message : "Failed to render diagram"
          );
        }
      }
    }

    render();

    return () => {
      cancelled = true;
    };
  }, [chart, baseId]);

  if (error) {
    return (
      <div className="rounded-md border border-destructive/30 px-4 py-3 text-sm text-destructive">
        Could not render diagram: {error}
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label={ariaLabel ?? "Diagram"}
      className={className}
      dangerouslySetInnerHTML={svg ? { __html: svg } : undefined}
    />
  );
}
