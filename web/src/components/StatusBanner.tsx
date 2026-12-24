import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import type { ReactNode } from 'react';

type Tone = 'info' | 'honest' | 'success' | 'error';

const TONE_STYLES: Record<Tone, string> = {
  info: 'border-border-soft bg-surface-muted/65 text-ink-muted',
  honest: 'border-amber-ink/15 bg-amber-soft/80 text-amber-ink',
  success: 'border-sage/20 bg-sage-soft text-sage-dark',
  error: 'border-red-200 bg-red-50/90 text-red-800',
};

export function StatusBanner({
  tone = 'info',
  title,
  children,
}: {
  tone?: Tone;
  title?: string;
  children: ReactNode;
}) {
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'error' ? AlertCircle : Info;
  return (
    <div className={`flex items-start gap-3 rounded-2xl border px-4 py-3.5 text-sm leading-relaxed ${TONE_STYLES[tone]}`}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0">
        {title && <p className="font-semibold tracking-tight">{title}</p>}
        <div>{children}</div>
      </div>
    </div>
  );
}
