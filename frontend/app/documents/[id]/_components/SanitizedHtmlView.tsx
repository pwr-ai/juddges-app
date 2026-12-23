import React, { useMemo } from 'react';
import DOMPurify from 'dompurify';

type Props = {
  htmlString?: string | null;
  metadata?: { title?: string | null };
};

export function SanitizedHtmlView({
  htmlString,
  metadata,
}: Props): React.JSX.Element {
  const { purified } = useMemo(() => {
    if (!htmlString) return { purified: '' };
    // DOMPurify has no `sanitize` without a DOM. The body HTML is fetched on
    // the client, so this branch is only a guard against a future SSR path
    // handing us content before hydration.
    if (typeof window === 'undefined' || !DOMPurify.isSupported) {
      return { purified: '' };
    }

    // Check if it's a full HTML document
    const isFullDocument = /<!doctype\s+html|<\s*html[\s>]/i.test(htmlString);

    let bodyContent = htmlString;

    if (isFullDocument) {
      // Extract body content
      const bodyMatch = htmlString.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
      if (bodyMatch) {
        bodyContent = bodyMatch[1];
        // If body contains doc-container, extract just that content
        // Use DOMParser to safely extract doc-container content
        const parser = new DOMParser();
        const doc = parser.parseFromString(bodyContent, 'text/html');
        const container = doc.querySelector('.doc-container');
        if (container) {
          bodyContent = container.innerHTML;
        }
      } else {
        // If no body tag, try to extract content from doc-container directly
        const containerMatch = htmlString.match(/<div[^>]*class\s*=\s*["']doc-container["'][^>]*>([\s\S]*?)<\/div>/i);
        if (containerMatch) {
          bodyContent = containerMatch[1];
        }
      }
    }

    // Sanitize HTML with DOMPurify (trusted content from our own API, sanitized for safety)
    let purified = DOMPurify.sanitize(bodyContent, {
      USE_PROFILES: { html: true },
      ALLOW_ARIA_ATTR: true,
      ALLOW_DATA_ATTR: false,
      FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed'],
      FORBID_ATTR: ['on*'],
      ADD_ATTR: ['target', 'rel'],
      RETURN_TRUSTED_TYPE: false,
    })
      // Ensure safe external links
      .replaceAll(/<a\s+([^>]*?)>/gi, (_m: string, attrs: string) => {
        const hasTarget = /\btarget\s*=/i.test(attrs);
        const hasRel = /\brel\s*=/i.test(attrs);
        let out = `<a ${attrs}`;
        if (!hasTarget) out = out.replace(/<a\s+/i, '<a target="_blank"');
        if (!hasRel) out = out.replace(/<a\s+/i, '<a rel="noopener noreferrer nofollow"');
        return out + '>';
      });

    // Remove <unk> tokens (unknown tokens from text processing/AI models)
    // Replace with empty string to clean up the content
    purified = purified.replace(/<unk>/gi, '');

    return { purified };
  }, [htmlString]);

  if (!htmlString) {
    return (
      <p className="py-12 text-center text-sm text-ink-soft">
        The judgment text is not available
      </p>
    );
  }

  return (
    <>
      {/* The source document's own <head> styles are not injected: they set
          `body` and `*` fonts and leak into the whole app. The law-report
          styles below are scoped to .document-content. */}
      <style>{`
        .document-content {
          font-family: var(--font-display);
          font-size: 1.0625rem;
          line-height: 1.7;
          color: var(--foreground);
          font-variant-numeric: oldstyle-nums proportional-nums;
          hyphens: auto;
          overflow-wrap: break-word;
        }
        .document-content [style*="background"] {
          background-color: transparent !important;
        }
        .document-content table,
        .document-content th,
        .document-content td {
          background-color: transparent !important;
        }
        .document-content .doc-container {
          max-width: 100% !important;
          padding: 0 !important;
          margin: 0 !important;
        }
        .document-content p {
          margin: 0 0 1em;
        }
        .document-content h1,
        .document-content h2,
        .document-content h3,
        .document-content h4,
        .document-content h5,
        .document-content h6 {
          font-family: var(--font-sans);
          font-size: 0.9375rem;
          font-weight: 500;
          line-height: 1.5;
          letter-spacing: 0;
          color: var(--foreground);
          text-transform: none;
          margin: 2em 0 0.75em;
          padding: 0;
          border: 0;
        }
        .document-content > *:first-child {
          margin-top: 0;
        }
        .document-content a {
          color: var(--primary);
          text-decoration: underline;
          text-underline-offset: 3px;
          text-decoration-thickness: 1px;
        }
        .document-content code,
        .document-content pre {
          font-family: var(--font-mono);
          font-size: 0.875rem;
        }
        .document-content table {
          width: 100%;
          margin: 1.5em 0;
          border-collapse: collapse;
          font-family: var(--font-sans);
          font-size: 0.875rem;
          line-height: 1.5;
        }
        .document-content th,
        .document-content td {
          border-bottom: 1px solid var(--border);
          padding: 0.5rem 0.75rem 0.5rem 0;
          text-align: left;
          vertical-align: top;
        }
        .document-content blockquote {
          margin: 1.25em 0;
          padding-left: 1.25em;
          border-left: 2px solid var(--border);
          color: var(--muted-foreground);
        }
        .document-content hr {
          margin: 2em 0;
          border: 0;
          border-top: 1px solid var(--border);
        }
        .document-content mark {
          background: var(--selection);
          color: inherit;
          border-radius: 2px;
          padding: 0 0.1em;
        }

        .document-content ul,
        .document-content ol {
          list-style-type: disc !important;
          padding-left: 1.5rem !important;
          margin: 1rem 0 !important;
        }
        .document-content ol {
          list-style-type: decimal !important;
        }
        .document-content ul ul {
          list-style-type: circle !important;
        }
        .document-content ul ul ul {
          list-style-type: square !important;
        }
        .document-content li {
          display: list-item !important;
          list-style-position: outside !important;
          margin: 0.25rem 0 !important;
        }
        .document-content > *:last-child,
        .document-content p:last-child {
          margin-bottom: 0 !important;
        }

        @media print {
          .document-content,
          div.document-content,
          [role="document"] {
            height: auto !important;
            min-height: 0 !important;
            max-height: none !important;
            overflow: visible !important;
            display: block !important;
            visibility: visible !important;
          }

          .document-content *,
          .document-content * * {
            overflow: visible !important;
            max-height: none !important;
            min-height: 0 !important;
            height: auto !important;
          }
        }
      `}</style>
      {/* Content is sanitized with DOMPurify above before being rendered */}
      <div
        className="document-content w-full max-w-[68ch]"
        role="document"
        aria-label={metadata?.title || 'Document'}
        dangerouslySetInnerHTML={{ __html: purified }}
      />
    </>
  );
}
