'use client';

import { useState } from 'react';
import { ChevronLeft, ChevronRight, UtensilsCrossed } from 'lucide-react';

import { useCachedResource } from '@/lib/cache';
import { fetchLunch, getWeek, lunchKey } from '@/lib/cache/lunch';
import { cn } from '@/lib/utils';
import { menuIconButtonClassName } from '@/components/ui/menu-styles';

import {
  WidgetEmpty,
  WidgetItemIcon,
  widgetListClassName,
  WidgetLoading,
  widgetRowClassName,
} from './WidgetContent';

const weekdayFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'long' });

export default function LunchWidget() {
  const [offset, setOffset] = useState(0);
  const { monday, week, year } = getWeek(offset);
  const { data, error } = useCachedResource(lunchKey(year, week), () => fetchLunch(year, week));

  const todayIndex = offset === 0 ? ((new Date().getDay() + 6) % 7) + 1 : 0;
  const menu = (data ?? [])
    .map((day) => {
      const date = new Date(monday);
      date.setDate(monday.getDate() + day.dayId - 1);

      return {
        id: day.dayId,
        name: weekdayFormat.format(date),
        today: day.dayId === todayIndex,
        meals: (day.dishes ?? [])
          .flatMap(({ dish }) => (dish ?? '').split(/\r?\n\r?\n/))
          .map((meal) => meal.replace(/\s+/g, ' ').trim())
          .filter(Boolean),
      };
    })
    .sort((first, second) => Number(second.today) - Number(first.today) || first.id - second.id);

  return (
    <div className="flex h-full flex-col">
      <div className="border-border/60 flex shrink-0 items-center justify-between gap-2 border-b pb-1">
        <p aria-live="polite" className="text-muted-foreground px-1 text-xs font-medium">
          Week {week}, {year}
        </p>
        <div className="flex">
          <button
            type="button"
            aria-label="Previous lunch week"
            className={cn(menuIconButtonClassName, 'size-9')}
            onClick={() => setOffset((value) => value - 1)}
          >
            <ChevronLeft aria-hidden="true" className="size-4" />
          </button>
          <button
            type="button"
            aria-label="Next lunch week"
            className={cn(menuIconButtonClassName, 'size-9')}
            onClick={() => setOffset((value) => value + 1)}
          >
            <ChevronRight aria-hidden="true" className="size-4" />
          </button>
        </div>
      </div>

      {data === null ? (
        error ? (
          <WidgetEmpty icon={UtensilsCrossed}>Lunch menu could not be loaded.</WidgetEmpty>
        ) : (
          <WidgetLoading />
        )
      ) : !menu.some((day) => day.meals.length) ? (
        <WidgetEmpty icon={UtensilsCrossed}>No lunch menu for this week.</WidgetEmpty>
      ) : (
        <ul className={widgetListClassName}>
          {menu.map((day) => (
            <li key={day.id} className={widgetRowClassName}>
              <WidgetItemIcon
                icon={UtensilsCrossed}
                className={day.today ? 'bg-brand-dim text-brand-strong' : undefined}
              />
              <div className="min-w-0">
                <h3 className="text-foreground text-sm font-semibold">
                  {day.name}{' '}
                  {day.today && <span className="text-brand-strong ml-1 text-xs">Today</span>}
                </h3>
                {day.meals.length ? (
                  <ul className="text-muted-foreground mt-1 space-y-1 text-xs leading-relaxed">
                    {day.meals.map((meal, index) => (
                      <li key={index} className="break-words">
                        {meal}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-muted-foreground mt-1 text-xs">No meal listed</p>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
