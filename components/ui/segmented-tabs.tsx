'use client';

import { useId } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import type { LucideIcon } from 'lucide-react';
import { Tabs } from 'radix-ui';

import { cn } from '@/lib/utils';

type SegmentedTabsProps<T extends string> = {
  label: string;
  value: T;
  options: readonly { value: NoInfer<T>; label: string; icon?: LucideIcon }[];
  compact?: boolean;
  className?: string;
};

/** Use inside a controlled Tabs.Root with the same value and matching Tabs.Content. */
export function SegmentedTabs<T extends string>({
  label,
  value,
  options,
  compact = false,
  className,
}: SegmentedTabsProps<T>) {
  const indicatorId = useId();
  const reduced = useReducedMotion();

  return (
    <Tabs.List
      aria-label={label}
      className={cn(
        'border-border bg-background/90 relative isolate flex w-fit max-w-full items-center rounded-xl border',
        compact ? 'gap-0.5 p-0.5' : 'flex-wrap gap-1 p-1',
        className
      )}
    >
      {options.map(({ value: id, label: title, icon: Icon }) => (
        <Tabs.Trigger
          key={id}
          value={id}
          className={cn(
            'text-muted-foreground hover:text-foreground data-[state=active]:text-foreground focus-visible:outline-brand-strong relative flex flex-auto items-center justify-center gap-2 rounded-lg text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-1 motion-safe:transition-colors',
            compact ? 'min-h-10 px-2 @xs:px-3 @2xl:min-h-8' : 'min-h-11 px-2 @xs:px-3 @xs:text-sm'
          )}
        >
          {value === id && (
            <motion.span
              aria-hidden
              layoutId={reduced ? undefined : indicatorId}
              initial={false}
              transition={{ type: 'spring', stiffness: 480, damping: 38 }}
              className="bg-brand-soft ring-brand/20 absolute inset-0 rounded-lg ring-1 ring-inset"
            />
          )}
          {Icon && (
            <Icon
              aria-hidden
              className={cn('relative size-4 shrink-0', options.length > 2 && 'hidden @sm:block')}
            />
          )}
          <span className="relative">{title}</span>
        </Tabs.Trigger>
      ))}
    </Tabs.List>
  );
}
