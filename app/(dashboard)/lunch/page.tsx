'use client';

import { useEffect, useState } from 'react';
import {
  CalendarDays,
  ChevronRight,
  Copy,
  Download,
  FileText,
  ImageDown,
  Leaf,
  RefreshCw,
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
import { WeekNavigation } from '@/components/week-navigation';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';

import { downloadMenu, type Format } from './download';
import { menuDays, menuText, type MealFilter, type MenuDay } from './menu';

function Dishes({ day }: { day: MenuDay }) {
  if (!day.meals.length) return <p className="text-muted-foreground text-sm">{day.empty}</p>;
  return (
    <ul className="grid min-w-0 gap-4 @3xl:grid-cols-2 @3xl:gap-x-8 [&>li:only-child]:col-span-full">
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
          <p className="text-base leading-6">{meal.text}</p>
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
  const key = lunchKey(year, week);
  const { data, refreshing, error, refresh } = useCachedResource(key, (force) =>
    fetchLunch(year, week, force)
  );
  const loading = data === null && !error;
  const days = menuDays(monday, data ?? [], filter);
  const hasMenu = days.some((day) => day.meals.length > 0);
  const noVegMatches = filter === 'veg' && days.some((day) => day.published);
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
    setSaving(true);
    try {
      await downloadMenu(format, title, days);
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
        className="size-11 @2xl:size-9"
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
      className="@container mx-auto max-w-7xl space-y-4 p-4 md:p-6"
    >
      <header className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight @sm:text-3xl">Lunch menu</h1>
        <div className="flex items-center gap-1">
          <Button
            size="icon"
            variant="ghost"
            className="size-11 @2xl:size-9"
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
            className="hidden h-11 sm:inline-flex @2xl:h-9"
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
                className="h-11 min-w-11 rounded-lg px-3 @2xl:h-9"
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
      <div className="border-border grid items-center gap-3 border-y py-3 @2xl:grid-cols-[auto_1fr_auto]">
        <WeekNavigation atHome={atHome} homeLabel={shortTitle} moveWeek={moveWeek} />
        <p aria-live="polite" aria-atomic="true" className="text-sm font-semibold tabular-nums">
          Week {week} <span className="text-muted-foreground font-normal">· {dates}</span>
        </p>
        <SegmentedTabs
          compact
          className="w-full @2xl:w-fit"
          label="Meal options"
          value={filter}
          options={[
            { value: 'all', label: 'All meals' },
            { value: 'veg', label: 'Veg', icon: Leaf },
          ]}
        />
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
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="skeleton h-28 rounded-xl motion-reduce:animate-none" />
            ))}
          </div>
        ) : data && !hasMenu ? (
          <div
            className="card-base flex flex-col items-center gap-3 px-4 py-10 text-center"
            role="status"
          >
            <CalendarDays aria-hidden className="text-muted-foreground size-7" />
            <h2 className="text-lg font-semibold">
              {noVegMatches ? 'No veg options marked this week' : 'No menu published for this week'}
            </h2>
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
            <div
              key={key + filter}
              className="card-base divide-border motion-safe:animate-in motion-safe:fade-in divide-y motion-safe:duration-150"
            >
              {days.map((day) => {
                const current = day.key === today;
                return (
                  <section
                    key={day.key}
                    aria-current={current ? 'date' : undefined}
                    className={cn(
                      'relative grid items-start gap-3 p-4 first:rounded-t-xl last:rounded-b-xl @xl:grid-cols-[9rem_1fr_auto] @xl:gap-6 @xl:p-5',
                      current && 'bg-brand-dim'
                    )}
                  >
                    <header className="flex flex-wrap items-baseline gap-x-2 gap-y-1 pr-12 @xl:block @xl:space-y-1 @xl:pr-0">
                      <h2 className={cn('font-semibold', current && 'text-brand-strong')}>
                        {day.name}
                      </h2>
                      <p className="text-muted-foreground text-sm tabular-nums">{day.date}</p>
                      {current && (
                        <span className="badge-today inline-block rounded-full px-2 py-0.5 text-xs font-medium">
                          Today
                        </span>
                      )}
                    </header>
                    <Dishes day={day} />
                    <div className="absolute top-2 right-2 @xl:static">{copyButton(day)}</div>
                  </section>
                );
              })}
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
