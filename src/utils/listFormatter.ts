import type React from 'react';

export type RichFormatAction = 'numbered' | 'bullet' | 'checkbox' | 'bold';

export interface BoldSegment {
  text: string;
  bold: boolean;
}

export function parseBoldSegments(text: string): BoldSegment[] {
  const segments: BoldSegment[] = [];
  const regex = /\*\*(.+?)\*\*/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        text: text.slice(lastIndex, match.index),
        bold: false,
      });
    }
    segments.push({
      text: match[1],
      bold: true,
    });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    segments.push({
      text: text.slice(lastIndex),
      bold: false,
    });
  }

  return segments.length > 0 ? segments : [{ text: '', bold: false }];
}

export function toggleCheckboxAtLine(content: string, lineIndex: number): string {
  const lines = content.split('\n');
  if (lineIndex < 0 || lineIndex >= lines.length) return content;
  const line = lines[lineIndex];
  const match = /^(\s*)([☐☑])\s(.*)$/.exec(line);
  if (!match) return content;
  const nextMark = match[2] === '☐' ? '☑' : '☐';
  lines[lineIndex] = `${match[1]}${nextMark} ${match[3]}`;
  return lines.join('\n');
}

function stripExistingListPrefix(line: string): {
  indent: string;
  rest: string;
  kind: 'numbered' | 'bullet' | 'checkbox' | null;
} {
  const numMatch = /^(\s*)\d+\.\s(.*)$/.exec(line);
  if (numMatch) {
    return { indent: numMatch[1], rest: numMatch[2], kind: 'numbered' };
  }
  const bulletMatch = /^(\s*)[•\-\*]\s(.*)$/.exec(line);
  if (bulletMatch) {
    return { indent: bulletMatch[1], rest: bulletMatch[2], kind: 'bullet' };
  }
  const checkMatch = /^(\s*)[☐☑]\s(.*)$/.exec(line);
  if (checkMatch) {
    return { indent: checkMatch[1], rest: checkMatch[2], kind: 'checkbox' };
  }
  const indentMatch = /^(\s*)(.*)$/.exec(line);
  return {
    indent: indentMatch ? indentMatch[1] : '',
    rest: indentMatch ? indentMatch[2] : line,
    kind: null,
  };
}

export function applyFormatToTextarea(
  textarea: HTMLTextAreaElement | null,
  value: string,
  action: RichFormatAction
): {
  nextValue: string;
  nextSelectionStart: number;
  nextSelectionEnd: number;
} {
  const selStart = textarea ? textarea.selectionStart : value.length;
  const selEnd = textarea ? textarea.selectionEnd : value.length;

  if (action === 'bold') {
    const selected = value.slice(selStart, selEnd);
    if (selected.length > 0) {
      // Check if selection itself is wrapped with **...**
      if (
        selected.startsWith('**') &&
        selected.endsWith('**') &&
        selected.length >= 4
      ) {
        const unwrapped = selected.slice(2, -2);
        const nextValue =
          value.slice(0, selStart) + unwrapped + value.slice(selEnd);
        return {
          nextValue,
          nextSelectionStart: selStart,
          nextSelectionEnd: selStart + unwrapped.length,
        };
      }
      // Or surrounded immediately by ** and **
      if (
        selStart >= 2 &&
        value.slice(selStart - 2, selStart) === '**' &&
        value.slice(selEnd, selEnd + 2) === '**'
      ) {
        const nextValue =
          value.slice(0, selStart - 2) + selected + value.slice(selEnd + 2);
        return {
          nextValue,
          nextSelectionStart: selStart - 2,
          nextSelectionEnd: selEnd - 2,
        };
      }
      const nextValue =
        value.slice(0, selStart) + `**${selected}**` + value.slice(selEnd);
      return {
        nextValue,
        nextSelectionStart: selStart + 2,
        nextSelectionEnd: selEnd + 2,
      };
    }

    const placeholder = 'bold text';
    const nextValue =
      value.slice(0, selStart) + `**${placeholder}**` + value.slice(selEnd);
    return {
      nextValue,
      nextSelectionStart: selStart + 2,
      nextSelectionEnd: selStart + 2 + placeholder.length,
    };
  }

  // Line-level list formatting ('numbered' | 'bullet' | 'checkbox')
  const lineStart = value.lastIndexOf('\n', Math.max(0, selStart - 1)) + 1;
  const rawLineEnd = value.indexOf('\n', selEnd);
  const lineEnd = rawLineEnd === -1 ? value.length : rawLineEnd;

  const block = value.slice(lineStart, lineEnd);
  const lines = block.split('\n');
  const parsed = lines.map(stripExistingListPrefix);
  const allSameKind = parsed.every((p) => p.kind === action);

  const nextLines = parsed.map((p, idx) => {
    if (allSameKind) {
      return `${p.indent}${p.rest}`;
    }
    if (action === 'numbered') {
      return `${p.indent}${idx + 1}. ${p.rest}`;
    }
    if (action === 'bullet') {
      return `${p.indent}• ${p.rest}`;
    }
    return `${p.indent}☐ ${p.rest}`;
  });

  const nextBlock = nextLines.join('\n');
  const nextValue =
    value.slice(0, lineStart) + nextBlock + value.slice(lineEnd);
  const nextCaret =
    selStart === selEnd ? lineStart + nextBlock.length : lineStart;
  const nextEnd = lineStart + nextBlock.length;

  return {
    nextValue,
    nextSelectionStart: nextCaret,
    nextSelectionEnd: nextEnd,
  };
}

export function handleRichListKeyDown(
  e: React.KeyboardEvent<HTMLTextAreaElement>,
  value: string,
  applyChange: (nextValue: string, selStart: number, selEnd: number) => void
): boolean {
  if (e.key !== 'Enter' || e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) {
    return false;
  }

  const target = e.currentTarget;
  const selStart = target.selectionStart;
  const selEnd = target.selectionEnd;
  if (selStart !== selEnd) return false;

  const lineStart = value.lastIndexOf('\n', Math.max(0, selStart - 1)) + 1;
  const rawLineEnd = value.indexOf('\n', selStart);
  const lineEnd = rawLineEnd === -1 ? value.length : rawLineEnd;
  const fullLine = value.slice(lineStart, lineEnd);
  const beforeCaretInLine = value.slice(lineStart, selStart);

  const numMatch = /^(\s*)(\d+)\.\s(.*)$/.exec(fullLine);
  if (numMatch) {
    e.preventDefault();
    const indent = numMatch[1];
    const num = Number(numMatch[2]);
    const rest = numMatch[3];
    if (rest.trim() === '' && beforeCaretInLine.trim() === `${num}.`) {
      const nextValue = value.slice(0, lineStart) + indent + value.slice(lineEnd);
      const pos = lineStart + indent.length;
      applyChange(nextValue, pos, pos);
      return true;
    }
    const insertion = `\n${indent}${num + 1}. `;
    const nextValue =
      value.slice(0, selStart) + insertion + value.slice(selStart);
    const pos = selStart + insertion.length;
    applyChange(nextValue, pos, pos);
    return true;
  }

  const bulletMatch = /^(\s*)([•\-\*])\s(.*)$/.exec(fullLine);
  if (bulletMatch) {
    e.preventDefault();
    const indent = bulletMatch[1];
    const rest = bulletMatch[3];
    if (rest.trim() === '') {
      const nextValue = value.slice(0, lineStart) + indent + value.slice(lineEnd);
      const pos = lineStart + indent.length;
      applyChange(nextValue, pos, pos);
      return true;
    }
    const insertion = `\n${indent}• `;
    const nextValue =
      value.slice(0, selStart) + insertion + value.slice(selStart);
    const pos = selStart + insertion.length;
    applyChange(nextValue, pos, pos);
    return true;
  }

  const checkMatch = /^(\s*)([☐☑])\s(.*)$/.exec(fullLine);
  if (checkMatch) {
    e.preventDefault();
    const indent = checkMatch[1];
    const rest = checkMatch[3];
    if (rest.trim() === '') {
      const nextValue = value.slice(0, lineStart) + indent + value.slice(lineEnd);
      const pos = lineStart + indent.length;
      applyChange(nextValue, pos, pos);
      return true;
    }
    const insertion = `\n${indent}☐ `;
    const nextValue =
      value.slice(0, selStart) + insertion + value.slice(selStart);
    const pos = selStart + insertion.length;
    applyChange(nextValue, pos, pos);
    return true;
  }

  return false;
}
