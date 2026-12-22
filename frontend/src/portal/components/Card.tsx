import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

/** A white panel with an optional icon heading, used across the portal. */
export default function Card({ title, Icon, action, children, className = '' }: {
  title?: string;
  Icon?: LucideIcon;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-2xl border border-stone-200 bg-white p-6 shadow-sm ${className}`}>
      {title && (
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-stone-900">
            {Icon && <span className="rounded-lg bg-orange-50 p-1.5 text-orange-600"><Icon className="h-4 w-4" aria-hidden="true" /></span>}
            {title}
          </h2>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** A label above a value. */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wide text-stone-500">{label}</p>
      <div className="mt-0.5 text-stone-900">{children}</div>
    </div>
  );
}

/** A big number with a label. */
export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="rounded-xl bg-stone-50 p-4">
      <p className="text-sm text-stone-500">{label}</p>
      <p className="mt-1 text-2xl font-bold text-stone-900">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-stone-500">{hint}</p>}
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="rounded-xl border border-dashed border-stone-300 p-6 text-center text-sm text-stone-500">{children}</p>;
}
