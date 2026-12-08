type BadgeTone = 'green' | 'blue' | 'amber' | 'rose' | 'slate';

const TONE_MAP: Record<BadgeTone, string> = {
  green: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300',
  blue: 'border-sky-400/30 bg-sky-400/10 text-sky-300',
  amber: 'border-amber-400/30 bg-amber-400/10 text-amber-300',
  rose: 'border-rose-400/30 bg-rose-400/10 text-rose-300',
  slate: 'border-slate-700 bg-slate-800/70 text-slate-300',
};

interface StatusBadgeProps {
  label: string;
  tone?: BadgeTone;
  dot?: boolean;
}

export function StatusBadge({ label, tone = 'slate', dot = false }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${TONE_MAP[tone]}`}
    >
      {dot && (
        <span
          className={`h-1.5 w-1.5 rounded-full ${
            tone === 'green'
              ? 'bg-emerald-400 shadow-[0_0_8px_#10f48a]'
              : tone === 'blue'
                ? 'bg-sky-400'
                : tone === 'amber'
                  ? 'bg-amber-400'
                  : tone === 'rose'
                    ? 'bg-rose-400'
                    : 'bg-slate-400'
          }`}
        />
      )}
      {label}
    </span>
  );
}
