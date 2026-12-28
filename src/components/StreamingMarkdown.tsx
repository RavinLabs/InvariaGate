import { Fragment, type ReactNode } from "react";

interface StreamingMarkdownProps {
  text: string;
  compact?: boolean;
  className?: string;
}

function renderInline(line: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  // Matches: **bold**, `code`, *italic*, [label](url)
  const tokenRe = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g;
  let last = 0;
  let idx = 0;
  let m: RegExpExecArray | null;

  while ((m = tokenRe.exec(line)) !== null) {
    if (m.index > last) {
      nodes.push(<Fragment key={`${keyPrefix}-t-${idx++}`}>{line.slice(last, m.index)}</Fragment>);
    }
    const tok = m[0];
    if (tok.startsWith("**") && tok.endsWith("**")) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${idx++}`} className="font-semibold text-primary">
          {tok.slice(2, -2)}
        </strong>
      );
    } else if (tok.startsWith("`") && tok.endsWith("`")) {
      nodes.push(
        <code
          key={`${keyPrefix}-c-${idx++}`}
          className="rounded border border-subtle/80 bg-canvas/80 px-1 py-0.5 font-mono text-[0.9em] text-accent"
        >
          {tok.slice(1, -1)}
        </code>
      );
    } else if (tok.startsWith("*") && tok.endsWith("*")) {
      nodes.push(
        <em key={`${keyPrefix}-i-${idx++}`} className="italic">
          {tok.slice(1, -1)}
        </em>
      );
    } else if (tok.startsWith("[")) {
      const linkMatch = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(tok);
      if (linkMatch) {
        nodes.push(
          <a
            key={`${keyPrefix}-a-${idx++}`}
            href={linkMatch[2]}
            target="_blank"
            rel="noreferrer"
            className="text-info underline decoration-info/40 underline-offset-2 hover:decoration-info"
          >
            {linkMatch[1]}
          </a>
        );
      } else {
        nodes.push(<Fragment key={`${keyPrefix}-u-${idx++}`}>{tok}</Fragment>);
      }
    }
    last = m.index + tok.length;
  }

  if (last < line.length) {
    nodes.push(<Fragment key={`${keyPrefix}-e-${idx++}`}>{line.slice(last)}</Fragment>);
  }
  return nodes;
}

/**
 * Lightweight, XSS-safe, streaming-friendly Markdown renderer.
 * Handles incomplete fenced blocks cleanly while tokens arrive.
 */
export function StreamingMarkdown({ text, compact = false, className = "" }: StreamingMarkdownProps) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // Fenced code block (tolerates unclosed fence mid-stream)
    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length && lines[i].trim().startsWith("```")) i += 1;
      blocks.push(
        <div
          key={`code-${i}`}
          className="overflow-hidden rounded-lg border border-subtle/80 bg-canvas/85"
        >
          {lang && (
            <div className="border-b border-subtle/60 bg-elevated/55 px-2.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-muted">
              {lang}
            </div>
          )}
          <pre className="overflow-x-auto p-2.5 font-mono text-[10px] leading-relaxed text-primary/90">
            <code>{codeLines.join("\n")}</code>
          </pre>
        </div>
      );
      continue;
    }

    // Blank line
    if (!trimmed) {
      i += 1;
      continue;
    }

    // Headings
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const cls =
        level === 1
          ? "text-sm font-bold text-primary"
          : level === 2
            ? "text-xs font-bold text-primary"
            : "text-[11px] font-semibold uppercase tracking-wide text-primary/90";
      blocks.push(
        <div key={`h-${i}`} className={cls}>
          {renderInline(headingMatch[2], `h-${i}`)}
        </div>
      );
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith("> ")) {
      blocks.push(
        <blockquote
          key={`q-${i}`}
          className="border-l-2 border-accent/60 pl-2.5 italic text-muted"
        >
          {renderInline(trimmed.slice(2), `q-${i}`)}
        </blockquote>
      );
      i += 1;
      continue;
    }

    // Unordered list
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      const start = i;
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${start}`} className="list-disc space-y-0.5 pl-4">
          {items.map((it, idx) => (
            <li key={`li-${start}-${idx}`}>{renderInline(it, `li-${start}-${idx}`)}</li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      const start = i;
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${start}`} className="list-decimal space-y-0.5 pl-4">
          {items.map((it, idx) => (
            <li key={`oli-${start}-${idx}`}>{renderInline(it, `oli-${start}-${idx}`)}</li>
          ))}
        </ol>
      );
      continue;
    }

    // Simple paragraph (group consecutive non-special lines)
    const paraLines: string[] = [];
    const start = i;
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !lines[i].trim().startsWith("```") &&
      !/^(#{1,4})\s+/.test(lines[i].trim()) &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith("> ")
    ) {
      paraLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push(
      <p key={`p-${start}`} className="leading-relaxed">
        {renderInline(paraLines.join(" "), `p-${start}`)}
      </p>
    );
  }

  return (
    <div className={`${compact ? "space-y-1.5 text-[10.5px]" : "space-y-2 text-xs"} ${className}`}>
      {blocks}
    </div>
  );
}
