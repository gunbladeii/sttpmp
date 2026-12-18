'use client';

import React from 'react';

interface RichTextRendererProps {
  text: string;
  className?: string;
}

type Block =
  | { type: 'paragraph'; content: string }
  | { type: 'ordered-list'; items: string[] }
  | { type: 'unordered-list'; items: string[] };

// Detects if a line is a numbered list item: "1.", "2.", "1)", "2)", "i.", "ii.", etc.
const ORDERED_RE = /^(\d+[.)]\s+|[ivxIVX]+[.)]\s+)/;
// Detects bullet point lines
const BULLET_RE = /^[-•*]\s+/;

function parseBlocks(text: string): Block[] {
  const rawLines = text.split(/\r?\n/);
  const blocks: Block[] = [];
  let i = 0;

  while (i < rawLines.length) {
    const line = rawLines[i].trim();

    if (!line) {
      i++;
      continue;
    }

    if (ORDERED_RE.test(line)) {
      const items: string[] = [];
      while (i < rawLines.length && ORDERED_RE.test(rawLines[i].trim())) {
        items.push(rawLines[i].trim().replace(ORDERED_RE, ''));
        i++;
      }
      blocks.push({ type: 'ordered-list', items });
      continue;
    }

    if (BULLET_RE.test(line)) {
      const items: string[] = [];
      while (i < rawLines.length && BULLET_RE.test(rawLines[i].trim())) {
        items.push(rawLines[i].trim().replace(BULLET_RE, ''));
        i++;
      }
      blocks.push({ type: 'unordered-list', items });
      continue;
    }

    // Accumulate consecutive non-empty, non-list lines into one paragraph
    const paragraphLines: string[] = [];
    while (
      i < rawLines.length &&
      rawLines[i].trim() &&
      !ORDERED_RE.test(rawLines[i].trim()) &&
      !BULLET_RE.test(rawLines[i].trim())
    ) {
      paragraphLines.push(rawLines[i].trim());
      i++;
    }
    if (paragraphLines.length > 0) {
      blocks.push({ type: 'paragraph', content: paragraphLines.join(' ') });
    }
  }

  return blocks;
}

export default function RichTextRenderer({ text, className = '' }: RichTextRendererProps) {
  if (!text) return null;

  const blocks = parseBlocks(text);

  return (
    <div className={`rich-text space-y-2 ${className}`}>
      {blocks.map((block, idx) => {
        if (block.type === 'ordered-list') {
          return (
            <ol key={idx} className="list-decimal list-outside ml-5 space-y-1">
              {block.items.map((item, j) => (
                <li key={j} className="text-sm leading-relaxed pl-1">
                  {item}
                </li>
              ))}
            </ol>
          );
        }

        if (block.type === 'unordered-list') {
          return (
            <ul key={idx} className="list-disc list-outside ml-5 space-y-1">
              {block.items.map((item, j) => (
                <li key={j} className="text-sm leading-relaxed pl-1">
                  {item}
                </li>
              ))}
            </ul>
          );
        }

        return (
          <p key={idx} className="text-sm leading-relaxed">
            {block.content}
          </p>
        );
      })}
    </div>
  );
}
