import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';

interface TechnicalDetailRow {
  label: string;
  value: ReactNode;
  mono?: boolean;
}

interface TechnicalDetailsProps {
  summary?: string;
  rows?: TechnicalDetailRow[];
  children?: ReactNode;
  className?: string;
}

export function TechnicalDetails({
  summary = 'Technical details',
  rows,
  children,
  className = '',
}: TechnicalDetailsProps) {
  return (
    <details
      className={`group rounded-2xl border border-border-soft bg-canvas text-xs text-ink-muted ${className}`}
    >
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 font-medium text-ink-muted transition-colors select-none hover:text-ink [&::-webkit-details-marker]:hidden">
        <span>{summary}</span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 transition-transform duration-200 group-open:rotate-180" />
      </summary>
      <div className="space-y-2.5 border-t border-border-soft px-4 py-3.5 leading-relaxed">
        {rows && rows.length > 0 && (
          <dl className="space-y-2">
            {rows.map((row) => (
              <div
                key={row.label}
                className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4"
              >
                <dt className="shrink-0 text-ink-muted">{row.label}</dt>
                <dd
                  className={`min-w-0 break-all text-ink sm:text-right ${row.mono ? 'font-mono text-[11px]' : ''}`}
                >
                  {row.value}
                </dd>
              </div>
            ))}
          </dl>
        )}
        {children}
      </div>
    </details>
  );
}
