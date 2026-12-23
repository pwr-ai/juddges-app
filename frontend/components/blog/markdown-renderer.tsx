"use client";

import ReactMarkdown from "react-markdown";
import { Components } from "react-markdown";
import { memo, useEffect, useMemo, useRef } from "react";
import hljs from "highlight.js/lib/core";
import typescript from "highlight.js/lib/languages/typescript";
import javascript from "highlight.js/lib/languages/javascript";
import python from "highlight.js/lib/languages/python";
import bash from "highlight.js/lib/languages/bash";
import json from "highlight.js/lib/languages/json";
import xml from "highlight.js/lib/languages/xml";
import sql from "highlight.js/lib/languages/sql";
import "highlight.js/styles/github-dark.css";
import { cn } from "@/lib/utils";
import Image from "next/image";
import Link from "next/link";
import { logger } from "@/lib/logger";

// Register languages
hljs.registerLanguage("typescript", typescript);
hljs.registerLanguage("javascript", javascript);
hljs.registerLanguage("python", python);
hljs.registerLanguage("bash", bash);
hljs.registerLanguage("json", json);
hljs.registerLanguage("xml", xml);
hljs.registerLanguage("sql", sql);

interface MarkdownRendererProps {
  content: string;
  className?: string;
}

// Code block component with syntax highlighting
function CodeBlock({ language, children }: { language: string; children: string }) {
  const codeRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (codeRef.current && language) {
      try {
        hljs.highlightElement(codeRef.current);
      } catch (error) {
        logger.error("Error highlighting code: ", error);
      }
    }
  }, [language, children]);

  return (
    <div className="my-6 relative group">
      {language && (
        <div className="absolute right-0 top-0 z-10 rounded-bl-md rounded-tr-md bg-muted px-2 py-0.5 font-mono text-xs text-ink-soft">
          {language}
        </div>
      )}
      <pre className="!bg-[#0d1117] !p-0 overflow-hidden rounded-md border border-border">
        <code
          ref={codeRef}
          className={cn(
            "hljs block overflow-x-auto p-6 text-sm leading-relaxed",
            language && `language-${language}`
          )}
          style={{
            fontFamily:
              'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace',
          }}
        >
          {children}
        </code>
      </pre>
    </div>
  );
}

// Static renderer map — hoisted to module scope so it is allocated once instead
// of on every MarkdownRenderer render.
const components: Components = {
    // Headings
    h1: ({ children }) => (
      <h1 className="mb-4 mt-10 scroll-m-20 text-2xl font-medium leading-8 text-foreground first:mt-0">
        {children}
      </h1>
    ),
    h2: ({ children }) => (
      <h2 className="mb-3 mt-10 scroll-m-20 text-xl font-medium leading-7 text-foreground first:mt-0">
        {children}
      </h2>
    ),
    h3: ({ children }) => (
      <h3 className="mb-2 mt-8 scroll-m-20 text-lg font-medium leading-7 text-foreground first:mt-0">
        {children}
      </h3>
    ),
    h4: ({ children }) => (
      <h4 className="mb-2 mt-6 scroll-m-20 text-base font-medium text-foreground">
        {children}
      </h4>
    ),
    h5: ({ children }) => (
      <h5 className="mb-2 mt-4 scroll-m-20 text-[15px] font-medium text-foreground">
        {children}
      </h5>
    ),
    h6: ({ children }) => (
      <h6 className="mb-2 mt-4 scroll-m-20 text-[15px] font-medium text-ink-soft">
        {children}
      </h6>
    ),

    // Paragraph
    p: ({ children }) => (
      <p className="mb-4 text-[15px] leading-7 text-foreground">
        {children}
      </p>
    ),

    // Links
    a: ({ href, children }) => {
      const isExternal = href?.startsWith("http");
      const isAnchor = href?.startsWith("#");

      if (isAnchor) {
        return (
          <a
            href={href}
            className="text-primary underline underline-offset-4 transition-colors hover:text-foreground"
          >
            {children}
          </a>
        );
      }

      if (isExternal) {
        return (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary underline underline-offset-4 transition-colors hover:text-foreground inline-flex items-center gap-1"
          >
            {children}
            <svg
              className="size-3"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
              />
            </svg>
          </a>
        );
      }

      return (
        <Link
          href={href || "#"}
          className="text-primary underline underline-offset-4 transition-colors hover:text-foreground"
        >
          {children}
        </Link>
      );
    },

    // Lists
    ul: ({ children }) => (
      <ul className="my-4 ml-6 list-disc space-y-1.5 marker:text-ink-muted">
        {children}
      </ul>
    ),
    ol: ({ children }) => (
      <ol className="my-4 ml-6 list-decimal space-y-1.5 marker:text-ink-muted">
        {children}
      </ol>
    ),
    li: ({ children }) => (
      <li className="text-[15px] leading-7 text-foreground">
        {children}
      </li>
    ),

    // Code blocks
    code: ({ className, children, ...props }) => {
      const match = /language-(\w+)/.exec(className || "");
      const language = match ? match[1] : "";
      const isInline = !match;

      if (isInline) {
        return (
          <code
            className="relative rounded-xs border border-border bg-muted px-1 py-0.5 font-mono text-[13px] text-foreground"
            {...props}
          >
            {children}
          </code>
        );
      }

      return <CodeBlock language={language}>{String(children).replace(/\n$/, "")}</CodeBlock>;
    },

    // Blockquotes
    blockquote: ({ children }) => (
      <blockquote className="my-6 border-l-2 border-border py-1 pl-5 text-ink-soft">
        {children}
      </blockquote>
    ),

    // Horizontal rule
    hr: () => <hr className="my-8 border-border" />,

    // Images
    img: ({ src, alt }) => {
      if (!src || typeof src !== 'string') return null;

      // Remote/placeholder hosts may not be allow-listed in next.config images,
      // so keep those as a lazy native <img>. Local/relative assets get the
      // optimised next/image pipeline (which is lazy by default).
      const isRemoteOrPlaceholder =
        src.startsWith("http") || src.startsWith("/api/placeholder");

      return (
        <span className="my-8 block overflow-hidden rounded-lg border border-border">
          {isRemoteOrPlaceholder ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={src}
              alt={alt || ""}
              loading="lazy"
              decoding="async"
              className="w-full h-auto object-cover"
            />
          ) : (
            <Image
              src={src}
              alt={alt || ""}
              width={1200}
              height={600}
              loading="lazy"
              className="w-full h-auto object-cover"
            />
          )}
          {alt && (
            <span className="mt-2 block px-4 pb-3 text-center text-sm text-ink-muted">
              {alt}
            </span>
          )}
        </span>
      );
    },

    // Tables
    table: ({ children }) => (
      <div className="my-6 w-full overflow-x-auto">
        <table className="w-full border-collapse overflow-hidden border border-border">
          {children}
        </table>
      </div>
    ),
    thead: ({ children }) => (
      <thead className="bg-muted">
        {children}
      </thead>
    ),
    tbody: ({ children }) => (
      <tbody className="divide-y divide-border">
        {children}
      </tbody>
    ),
    tr: ({ children }) => (
      <tr className="border-b border-border transition-colors hover:bg-muted/50">
        {children}
      </tr>
    ),
    th: ({ children }) => (
      <th className="px-4 py-2.5 text-left text-sm font-medium">
        {children}
      </th>
    ),
    td: ({ children }) => (
      <td className="px-4 py-3 text-sm">
        {children}
      </td>
    ),

    // Strong and emphasis
    strong: ({ children }) => (
      <strong className="font-medium text-foreground">
        {children}
      </strong>
    ),
    em: ({ children }) => (
      <em className="italic">
        {children}
      </em>
    ),

    // Deleted text
    del: ({ children }) => (
      <del className="line-through text-muted-foreground">
        {children}
      </del>
    ),

    // Pre (for code blocks container)
    pre: ({ children }) => (
      <div className="overflow-hidden rounded-md">
        {children}
      </div>
    ),
};

export const MarkdownRenderer = memo(function MarkdownRenderer({
  content,
  className,
}: MarkdownRendererProps) {
  // ReactMarkdown re-parses on every render; memoise the rendered tree so it
  // only re-runs when the markdown content actually changes.
  const rendered = useMemo(
    () => <ReactMarkdown components={components}>{content}</ReactMarkdown>,
    [content]
  );

  return (
    <div
      className={cn(
        "prose prose-lg max-w-none prose-headings:scroll-m-20",
        className
      )}
    >
      {rendered}
    </div>
  );
});
