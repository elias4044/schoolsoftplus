import { ChevronLeft, ChevronRight } from 'lucide-react';

import { Button } from '@/components/ui/button';

type WeekNavigationProps = {
  atHome: boolean;
  homeLabel: string;
  moveWeek: (delta: -1 | 0 | 1) => void;
};

export function WeekNavigation({ atHome, homeLabel, moveWeek }: WeekNavigationProps) {
  return (
    <div
      role="group"
      aria-label="Week navigation"
      className="border-border bg-card grid grid-cols-[auto_1fr_auto] items-center rounded-xl border p-0.5"
    >
      <Button
        variant="ghost"
        size="icon"
        className="size-11 @2xl:size-9"
        onClick={() => moveWeek(-1)}
        aria-label="Previous week"
      >
        <ChevronLeft />
      </Button>
      <Button
        variant="ghost"
        size="sm"
        className="h-11 min-w-24 @2xl:h-9"
        onClick={() => moveWeek(0)}
        disabled={atHome}
      >
        {homeLabel}
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="size-11 @2xl:size-9"
        onClick={() => moveWeek(1)}
        aria-label="Next week"
      >
        <ChevronRight />
      </Button>
    </div>
  );
}
