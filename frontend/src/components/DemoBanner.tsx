import { FlaskConical } from 'lucide-react';
import { DEMO_BANNER_TEXT } from '../data/demoData';

interface DemoBannerProps {
  label?: string;
  description?: string;
}

export function DemoBanner({
  label = 'DEVELOPMENT DEMO',
  description = DEMO_BANNER_TEXT,
}: DemoBannerProps) {
  return (
    <div
      role="status"
      className="flex flex-col gap-2 rounded-xl border border-sky-400/25 bg-sky-500/8 px-4 py-3 text-xs text-sky-100 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex items-start gap-2.5 sm:items-center">
        <span className="mt-0.5 inline-flex shrink-0 items-center gap-1.5 rounded-md border border-emerald-400/35 bg-emerald-400/12 px-2 py-0.5 font-mono text-[11px] font-semibold tracking-wider text-emerald-300 sm:mt-0">
          <FlaskConical className="h-3.5 w-3.5" />
          {label}
        </span>
        <p className="leading-relaxed text-slate-300">{description}</p>
      </div>
      <span className="shrink-0 font-mono text-[11px] text-sky-300/80">
        PHASE 2 · UI PREVIEW ONLY
      </span>
    </div>
  );
}
