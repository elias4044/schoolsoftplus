import type { LucideIcon } from 'lucide-react';

import { cn } from '@/lib/utils';

export const widgetListClassName =
  'h-full divide-y divide-border/60 overflow-y-auto overscroll-contain pr-1';
export const widgetRowClassName = 'flex min-w-0 items-start gap-3 px-1 py-2.5';
export const widgetLinkClassName =
  'rounded-md transition-colors hover:bg-overlay-hover focus-visible:bg-overlay-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring';
export const widgetTitleClassName = 'text-sm leading-snug font-medium text-foreground';
export const widgetDetailClassName = 'text-xs leading-snug text-muted-foreground';

export function WidgetItemIcon({
  icon: Icon,
  className,
}: {
  icon: LucideIcon;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'bg-muted text-muted-foreground grid size-8 shrink-0 place-items-center rounded-lg',
        className
      )}
    >
      <Icon aria-hidden="true" className="size-4" />
    </span>
  );
}

export function WidgetEmpty({
  icon: Icon,
  children,
}: {
  icon: LucideIcon;
  children: React.ReactNode;
}) {
  return (
    <div className="text-muted-foreground flex h-full flex-col items-center justify-center gap-2 px-2 text-center text-sm">
      <Icon aria-hidden="true" className="size-5 shrink-0" />
      <p>{children}</p>
    </div>
  );
}

export function WidgetLoading({ rows = 2 }: { rows?: number }) {
  return (
    <div role="status" className="space-y-3 px-1 py-2">
      <span className="sr-only">Loading widget</span>
      {Array.from({ length: rows }, (_, index) => (
        <div
          aria-hidden="true"
          key={index}
          className="flex items-center gap-3 motion-safe:animate-pulse"
        >
          <div className="bg-muted size-8 shrink-0 rounded-lg" />
          <div className="flex-1 space-y-2">
            <div className="bg-muted h-2.5 w-2/3 rounded" />
            <div className="bg-muted h-2 w-1/3 rounded" />
          </div>
        </div>
      ))}
    </div>
  );
}
