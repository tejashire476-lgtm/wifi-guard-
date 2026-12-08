import type { LucideIcon } from 'lucide-react';

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle: string;
  icon: LucideIcon;
  accent?: 'green' | 'blue' | 'amber' | 'rose';
  badge?: string;
}

const ACCENT_STYLES: Record<NonNullable<StatCardProps['accent']>, string> = {
  green: 'border-emerald-400/25 text-emerald-300 bg-emerald-400/10',
  blue: 'border-sky-400/25 text-sky-300 bg-sky-400/10',
  amber: 'border-amber-400/25 text-amber-300 bg-amber-400/10',
  rose: 'border-rose-400/25 text-rose-300 bg-rose-400/10',
};

export function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  accent = 'green',
  badge = 'SAMPLE',
}: StatCardProps) {
  return (
    <div className="wg-panel rounded-xl p-5 transition duration-200 hover:border-sky-400/35">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
              {title}
            </p>
            <span className="rounded border border-slate-700 bg-slate-900/90 px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
              {badge}
            </span>
          </div>
          <p className="mt-2.5 text-2xl font-semibold tracking-tight text-white">
            {value}
          </p>
        </div>
        <div
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${ACCENT_STYLES[accent]}`}
        >
          <Icon className="h-5 w-5" />
        </div>
      </div>
      <p className="mt-3 text-xs text-slate-400">{subtitle}</p>
    </div>
  );
}
