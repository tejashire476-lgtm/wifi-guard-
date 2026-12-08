import type { ReactNode } from 'react';
import { Inbox, Loader2 } from 'lucide-react';

export function LoadingState({ message = 'Loading UI preview state...' }: { message?: string }) {
  return (
    <div className="wg-panel flex flex-col items-center justify-center gap-3 rounded-xl px-6 py-14 text-center">
      <Loader2 className="h-7 w-7 animate-spin text-emerald-400" />
      <p className="text-sm font-medium text-slate-200">{message}</p>
      <p className="text-xs text-slate-400">
        Simulated UI loading transition (no live network requests in Phase 2).
      </p>
    </div>
  );
}

interface EmptyStateProps {
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="wg-panel flex flex-col items-center justify-center gap-3 rounded-xl px-6 py-14 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full border border-sky-400/20 bg-sky-500/10 text-sky-300">
        <Inbox className="h-6 w-6" />
      </div>
      <div>
        <h3 className="text-sm font-semibold text-white">{title}</h3>
        <p className="mt-1 max-w-md text-xs text-slate-400">{description}</p>
      </div>
      {action && <div className="mt-1">{action}</div>}
    </div>
  );
}
