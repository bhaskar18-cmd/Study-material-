import { CheckSquare, Square } from 'lucide-react';
import { parseBoldSegments } from '../utils/listFormatter';

interface RichFormattedTextProps {
  content: string;
  onToggleCheckbox?: (lineIndex: number) => void;
  placeholder?: string;
  lined?: boolean;
  className?: string;
}

function renderBoldText(text: string) {
  const segments = parseBoldSegments(text);
  return segments.map((seg, idx) =>
    seg.bold ? (
      <strong key={idx} className="font-bold text-slate-950">
        {seg.text}
      </strong>
    ) : (
      <span key={idx}>{seg.text}</span>
    )
  );
}

export function RichFormattedText({
  content,
  onToggleCheckbox,
  placeholder = 'Empty note...',
  lined = false,
  className = '',
}: RichFormattedTextProps) {
  if (!content.trim()) {
    return (
      <p className={`text-xs italic text-slate-400 ${className}`}>
        {placeholder}
      </p>
    );
  }

  const lines = content.split('\n');

  return (
    <div className={`space-y-1 text-sm leading-relaxed text-slate-800 ${className}`}>
      {lines.map((line, idx) => {
        const lineBorder = lined ? 'border-b border-blue-100/80 pb-1' : '';

        const checkMatch = /^(\s*)([☐☑])\s(.*)$/.exec(line);
        if (checkMatch) {
          const checked = checkMatch[2] === '☑';
          const body = checkMatch[3];
          return (
            <div
              key={idx}
              className={`flex items-start gap-2 ${lineBorder}`}
              style={{ paddingLeft: `${Math.min(24, checkMatch[1].length * 6)}px` }}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleCheckbox?.(idx);
                }}
                aria-label={checked ? 'Uncheck item' : 'Check item'}
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded transition-colors ${
                  checked
                    ? 'text-blue-600 hover:text-blue-700'
                    : 'text-slate-500 hover:text-blue-600'
                }`}
              >
                {checked ? (
                  <CheckSquare className="h-4 w-4" />
                ) : (
                  <Square className="h-4 w-4" />
                )}
              </button>
              <span
                className={`min-w-0 flex-1 break-words ${
                  checked ? 'text-slate-400 line-through' : 'text-slate-800'
                }`}
              >
                {body ? renderBoldText(body) : '\u00A0'}
              </span>
            </div>
          );
        }

        const numMatch = /^(\s*)(\d+\.)\s(.*)$/.exec(line);
        if (numMatch) {
          return (
            <div
              key={idx}
              className={`flex items-start gap-1.5 ${lineBorder}`}
              style={{ paddingLeft: `${Math.min(24, numMatch[1].length * 6)}px` }}
            >
              <span className="mt-0.5 shrink-0 font-mono text-xs font-semibold text-slate-500 tabular-nums">
                {numMatch[2]}
              </span>
              <span className="min-w-0 flex-1 break-words">
                {numMatch[3] ? renderBoldText(numMatch[3]) : '\u00A0'}
              </span>
            </div>
          );
        }

        const bulletMatch = /^(\s*)[•\-\*]\s(.*)$/.exec(line);
        if (bulletMatch) {
          return (
            <div
              key={idx}
              className={`flex items-start gap-2 ${lineBorder}`}
              style={{ paddingLeft: `${Math.min(24, bulletMatch[1].length * 6)}px` }}
            >
              <span
                className="mt-0.5 shrink-0 text-sm font-bold text-slate-500"
                aria-hidden="true"
              >
                •
              </span>
              <span className="min-w-0 flex-1 break-words">
                {bulletMatch[2] ? renderBoldText(bulletMatch[2]) : '\u00A0'}
              </span>
            </div>
          );
        }

        return (
          <div key={idx} className={`min-h-[1.35rem] break-words ${lineBorder}`}>
            {line ? renderBoldText(line) : '\u00A0'}
          </div>
        );
      })}
    </div>
  );
}
