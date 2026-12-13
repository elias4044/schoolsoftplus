'use client';

import { useEffect, useRef, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileText,
  ImageDown,
  Leaf,
  RefreshCw,
  UtensilsCrossed,
} from 'lucide-react';
import { Tabs } from 'radix-ui';

import { useCachedResource } from '@/lib/cache';
import { fetchLunch, lunchKey, prefetchLunchWeeks } from '@/lib/cache/lunch';
import { useLunchWeek } from '@/lib/useLunchWeek';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';

import { downloadMenu, type Format } from './download';
import { LunchArt } from './lunch-art';
import styles from './lunch.module.css';
import { menuDays, menuText, type MealFilter, type MenuDay } from './menu';

function Dishes({ day, featured = false }: { day: MenuDay; featured?: boolean }) {
  if (!day.meals.length) return <p className="text-muted-foreground text-sm">{day.empty}</p>;
  return (
    <ul className="space-y-4">
      {day.meals.map((meal, i) => (
        <li key={i} className="min-w-0 wrap-anywhere">
          {(meal.label || meal.veg) && (
            <p
              className={cn(
                'mb-1 flex items-center gap-1.5 text-sm font-medium',
                meal.veg ? 'text-success' : 'text-muted-foreground'
              )}
            >
              {meal.veg && <Leaf aria-hidden className="size-4 shrink-0" />}
              {meal.label || 'Veg'}
            </p>
          )}
          <p
            className={
              featured
                ? 'text-lg leading-snug font-medium tracking-tight @2xl:text-xl'
                : 'text-base leading-relaxed'
            }
          >
            {meal.text}
          </p>
        </li>
      ))}
    </ul>
  );
}

export default function LunchPage() {
  const { monday, year, week, range, weekday, offset, moveWeek, atHome, today } = useLunchWeek();
  const [filter, setFilter] = useState<MealFilter>('all');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const art = useRef<SVGSVGElement>(null);
  const key = lunchKey(year, week);
  const { data, refreshing, error, refresh } = useCachedResource(key, (force) =>
    fetchLunch(year, week, force)
  );
  const loading = data === null && !error;
  const days = menuDays(monday, data ?? [], filter);
  const hasMenu = days.some((day) => day.meals.length > 0);
  const index = Math.max(
    0,
    days.findIndex((day) => day.key === today)
  );
  const focus = days[index];
  // Keep the next school day within reach. Exports stay in calendar order.
  const others = [...days.slice(index + 1), ...days.slice(0, index)];
  const noVegMatches = filter === 'veg' && days.some((day) => day.published);
  const period =
    offset === 0 ? 'This week' : offset === 1 ? 'Next week' : offset === -1 ? 'Last week' : '';
  const dates = range.includes(String(year)) ? range : range + ', ' + year;
  const title = [filter === 'all' ? 'Lunch menu' : 'Veg menu', 'Week ' + week, dates].join(' · ');
  const shortTitle = weekday >= 5 ? 'Next week' : 'This week';
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 2600);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.isComposing) return;
      if (
        !(e.target instanceof HTMLElement) ||
        e.target.isContentEditable ||
        e.target.closest(
          'input,textarea,select,[role="dialog"],[role="menu"],[role="tablist"],[role="combobox"],[role="listbox"]'
        )
      )
        return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        moveWeek(e.key === 'ArrowLeft' ? -1 : 1);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moveWeek]);

  useEffect(() => {
    if (!refreshing && !error)
      void prefetchLunchWeeks([offset + 1, offset - 1], { maxAgeMs: 60_000 });
  }, [offset, refreshing, error, key]);

  async function copy(day?: MenuDay) {
    try {
      await navigator.clipboard.writeText(menuText(title, day ? [day] : days));
      setNotice(day ? day.name + ' copied' : 'Week copied');
    } catch {
      setNotice('Copy failed. Try downloading the text file.');
    }
  }
  async function download(format: Format) {
    if (!art.current) return;
    setSaving(true);
    try {
      await downloadMenu(format, title, days, art.current);
    } catch {
      setNotice('Download failed. Try another format.');
    } finally {
      setSaving(false);
    }
  }
  function copyButton(day: MenuDay) {
    return (
      <Button
        aria-label={'Copy ' + day.name + ' menu'}
        title={'Copy ' + day.name + ' menu'}
        variant="ghost"
        size="icon"
        className="size-11"
        disabled={!day.meals.length}
        onClick={() => copy(day)}
      >
        <Copy />
      </Button>
    );
  }

  return (
    <Tabs.Root
      value={filter}
      onValueChange={(v) => setFilter(v as MealFilter)}
      className="@container mx-auto max-w-[88rem] space-y-4 p-4 md:p-6"
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight @sm:text-2xl">
            <UtensilsCrossed className="text-brand-strong size-6" aria-hidden />
            Lunch menu
          </h1>
        </div>
        <div className="flex items-center gap-1">
          <Button
            size="icon"
            variant="ghost"
            className="size-11"
            aria-label="Refresh menu"
            title="Refresh menu"
            disabled={refreshing}
            onClick={refresh}
          >
            <RefreshCw className={cn(refreshing && 'motion-safe:animate-spin')} />
          </Button>
          <Button
            variant="ghost"
            aria-label="Copy week"
            title="Copy week"
            className="hidden h-11 sm:inline-flex"
            disabled={!hasMenu}
            onClick={() => copy()}
          >
            <Copy />
            Copy week
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                disabled={!hasMenu || saving}
                aria-label="Download menu"
                className="h-11 min-w-11 rounded-lg px-3"
                loading={saving}
              >
                <Download />
                <span className="hidden @sm:inline">Download</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem className="sm:hidden" onSelect={() => copy()}>
                <Copy />
                Copy week
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void download('png')}>
                <ImageDown />
                Menu image (.png)
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void download('ics')}>
                <CalendarDays />
                Calendar (.ics)
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void download('txt')}>
                <FileText />
                Plain text (.txt)
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex w-full items-center justify-between gap-2 @2xl:w-auto @2xl:gap-4">
          <Button
            variant="outline"
            size="icon"
            className="size-11"
            onClick={() => moveWeek(-1)}
            aria-label="Previous week"
          >
            <ChevronLeft />
          </Button>
          <div aria-live="polite" aria-atomic="true" className="min-w-0 text-center tabular-nums">
            <h2 className="text-sm font-semibold @sm:text-base">
              {period && period + ' · '}Week {week}
            </h2>
            <p className="text-muted-foreground text-xs @xs:text-sm">{dates}</p>
          </div>
          <Button
            variant="outline"
            size="icon"
            className="size-11"
            onClick={() => moveWeek(1)}
            aria-label="Next week"
          >
            <ChevronRight />
          </Button>
        </div>
        <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2 @2xl:justify-end">
          {!atHome && (
            <Button
              variant="ghost"
              className="text-brand-strong h-11 px-2"
              aria-label={
                weekday >= 5 ? 'Return to the upcoming school week' : 'Return to this week'
              }
              onClick={() => moveWeek(0)}
            >
              {shortTitle}
            </Button>
          )}
          <SegmentedTabs
            label="Meal options"
            value={filter}
            options={[
              { value: 'all', label: 'All meals' },
              { value: 'veg', label: 'Veg', icon: Leaf },
            ]}
          />
        </div>
      </div>
      <Tabs.Content
        value={filter}
        className="focus-visible:outline-brand-strong space-y-4 rounded-xl focus-visible:outline-2"
      >
        {filter === 'veg' && (
          <p className="text-muted-foreground text-sm">
            Only dishes labelled vegetarian or vegan by the school are shown.
          </p>
        )}
        {error && (
          <div
            role="alert"
            className="card-base flex flex-wrap items-center justify-between gap-2 p-4 text-sm"
          >
            {data
              ? 'Could not refresh. Showing the saved menu.'
              : 'Could not load this week’s menu.'}
            <Button variant="outline" onClick={refresh}>
              Try again
            </Button>
          </div>
        )}
        {loading ? (
          <div role="status" className="space-y-4">
            <span className="sr-only">Loading menu</span>
            <div className="skeleton h-64 rounded-2xl motion-reduce:animate-none" />
            <div className="grid gap-3 @xl:grid-cols-2">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="skeleton h-40 rounded-xl motion-reduce:animate-none" />
              ))}
            </div>
          </div>
        ) : data && !hasMenu ? (
          <div
            className="card-base flex flex-col items-center gap-3 px-4 py-10 text-center"
            role="status"
          >
            <CalendarDays aria-hidden className="text-muted-foreground size-7" />
            <h3 className="text-lg font-semibold">
              {noVegMatches ? 'No veg options marked this week' : 'No menu published for this week'}
            </h3>
            {noVegMatches ? (
              <Button variant="outline" onClick={() => setFilter('all')}>
                Show all meals
              </Button>
            ) : (
              <Button variant="outline" onClick={() => moveWeek(1)}>
                Check next week <ChevronRight />
              </Button>
            )}
          </div>
        ) : (
          data && (
            <div key={key + filter} className={cn(styles.reveal, 'space-y-4')}>
              <section
                className={cn(
                  styles.feature,
                  'border-border rounded-2xl border p-4 @sm:p-6 @2xl:flex @2xl:min-h-[min(31cqw,310px)] @2xl:items-center @4xl:p-8'
                )}
              >
                <LunchArt ref={art} />
                <div className="relative min-w-0 @2xl:w-[57%]">
                  <header className="mb-4 flex min-h-[min(22cqw,100px)] items-center gap-1 pr-[30%] @2xl:min-h-0 @2xl:pr-0">
                    <div className="flex-1">
                      {focus.key === today && (
                        <p className="text-brand-strong mb-1 text-sm font-semibold">Today</p>
                      )}
                      <h3
                        aria-current={focus.key === today ? 'date' : undefined}
                        className="flex flex-wrap items-baseline gap-x-3 text-2xl font-bold tracking-tight @sm:text-3xl"
                      >
                        {focus.name}
                        <span className="text-muted-foreground text-base font-normal tracking-normal">
                          {focus.date}
                        </span>
                      </h3>
                    </div>
                    <div className="hidden @2xl:block">{copyButton(focus)}</div>
                  </header>
                  <Dishes day={focus} featured />
                  <div className="mt-2 flex justify-end @2xl:hidden">{copyButton(focus)}</div>
                </div>
              </section>
              <div className="grid gap-3 @xl:grid-cols-2 @6xl:grid-cols-4">
                {others.map((day) => (
                  <section key={day.key} className="card-base min-w-0 p-4 @sm:p-5">
                    <header className="border-border mb-4 flex items-center justify-between gap-1 border-b pb-3">
                      <h3 className="flex flex-wrap items-baseline gap-x-2 text-lg font-semibold tracking-tight">
                        {day.name}
                        <span className="text-muted-foreground text-sm font-normal tracking-normal">
                          {day.date}
                        </span>
                      </h3>
                      {copyButton(day)}
                    </header>
                    <Dishes day={day} />
                  </section>
                ))}
              </div>
            </div>
          )
        )}
      </Tabs.Content>
      <div
        role="status"
        className="pointer-events-none fixed inset-x-4 bottom-6 z-50 flex justify-center"
      >
        {notice && (
          <p className="bg-foreground text-background rounded-xl px-4 py-3 text-sm font-medium shadow-md">
            {notice}
          </p>
        )}
      </div>
    </Tabs.Root>
  );
}
