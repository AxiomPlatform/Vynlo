import { Fragment } from 'react';
import { renderTextWithMentions } from '../../lib/mentionHighlight';
import { parseRichBlocks, type InlineNode } from '../../lib/richText';

type RichTextRendererProps = {
  content: string;
  className?: string;
  highlightUsername?: string | null;
};

function renderInline(
  nodes: InlineNode[],
  keyPrefix: string,
  highlightUsername?: string | null,
) {
  return nodes.map((node, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (node.type) {
      case 'text':
        return (
          <Fragment key={key}>
            {renderTextWithMentions(node.text, highlightUsername, { keyPrefix: key })}
          </Fragment>
        );
      case 'bold':
        return (
          <strong key={key} className="font-semibold text-slate-950 dark:text-slate-50">
            {renderInline(node.children, key, highlightUsername)}
          </strong>
        );
      case 'italic':
        return (
          <em key={key} className="italic">
            {renderInline(node.children, key, highlightUsername)}
          </em>
        );
      case 'underline':
        return (
          <u key={key} className="underline decoration-slate-400 underline-offset-2 dark:decoration-slate-500">
            {renderInline(node.children, key, highlightUsername)}
          </u>
        );
      case 'link':
        return (
          <a
            key={key}
            href={node.href}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-cobalt-700 underline decoration-cobalt-300 underline-offset-2 transition-colors hover:text-cobalt-800 hover:decoration-cobalt-600 dark:text-cobalt-400 dark:decoration-cobalt-500/50 dark:hover:text-cobalt-300"
          >
            {node.label}
          </a>
        );
    }
  });
}

/**
 * Renders formatted post text strictly as safe React nodes parsed from our
 * restricted markup AST. Never injects raw HTML.
 */
export function RichTextRenderer({
  content,
  className = '',
  highlightUsername,
}: RichTextRendererProps) {
  const blocks = parseRichBlocks(content);
  if (blocks.length === 0) return null;

  return (
    <div
      className={`space-y-2.5 break-words text-[14.5px] leading-relaxed text-slate-800 dark:text-slate-200 ${className}`}
    >
      {blocks.map((block, bIdx) => {
        const key = `b-${bIdx}`;
        if (block.type === 'heading') {
          if (block.level === 2) {
            return (
              <h3
                key={key}
                className="font-display text-base font-bold tracking-[-0.015em] text-slate-950 dark:text-slate-50 pt-0.5"
              >
                {renderInline(block.children, key, highlightUsername)}
              </h3>
            );
          }
          return (
            <h4
              key={key}
              className="font-display text-[15px] font-semibold tracking-[-0.01em] text-slate-900 dark:text-slate-100"
            >
              {renderInline(block.children, key, highlightUsername)}
            </h4>
          );
        }

        if (block.type === 'ul') {
          return (
            <ul key={key} className="list-disc space-y-1 pl-5 marker:text-slate-400 dark:marker:text-slate-500">
              {block.items.map((item, iIdx) => (
                <li key={`${key}-li-${iIdx}`}>
                  {renderInline(item, `${key}-li-${iIdx}`, highlightUsername)}
                </li>
              ))}
            </ul>
          );
        }

        if (block.type === 'ol') {
          return (
            <ol key={key} className="list-decimal space-y-1 pl-5 marker:font-mono marker:text-xs marker:text-slate-500 dark:marker:text-slate-400">
              {block.items.map((item, iIdx) => (
                <li key={`${key}-li-${iIdx}`}>
                  {renderInline(item, `${key}-li-${iIdx}`, highlightUsername)}
                </li>
              ))}
            </ol>
          );
        }

        return (
          <p key={key} className="whitespace-pre-wrap">
            {block.lines.map((lineNodes, lIdx) => (
              <Fragment key={`${key}-l-${lIdx}`}>
                {lIdx > 0 && <br />}
                {renderInline(lineNodes, `${key}-l-${lIdx}`, highlightUsername)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
