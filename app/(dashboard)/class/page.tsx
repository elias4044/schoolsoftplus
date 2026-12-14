'use client';

import { useMemo, useRef, useState } from 'react';
import {
  Briefcase,
  Download,
  GraduationCap,
  LayoutGrid,
  List,
  RefreshCw,
  Search,
  Users,
  X,
} from 'lucide-react';
import { Tabs } from 'radix-ui';

import { useAuth } from '@/lib/auth-context';
import { fetchCached, useCachedResource } from '@/lib/cache';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { SegmentedTabs } from '@/components/ui/segmented-tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

import { Campus } from './campus';
import { Contact } from './contact';
import {
  defaults,
  fetchDirectory,
  filterDirectory,
  type Criteria,
  type Group,
  type Tab,
} from './directory';
import { downloadDirectory, formats, type Format } from './export';

const empty: Group[] = [];
function preview(groups: Group[]): Group[] {
  return groups.map((g) => ({
    section: g.section,
    members: g.members.map((p) =>
      'roles' in p
        ? {
            name: p.name,
            email: p.email,
            roles: p.roles,
            firstName: p.firstName,
            lastName: p.lastName,
            workphone: null,
            contactInfo: null,
            pictureUrl: null,
          }
        : { name: p.name, email: p.email, address: null }
    ),
  }));
}

function useDirectory(tab: Tab) {
  const { session } = useAuth();
  const key = 'directory:' + JSON.stringify([session?.school, session?.userId, tab]);
  const { data, refreshing, error, refresh } = useCachedResource<Group[]>(key, (force) =>
    fetchCached(key, 5 * 60_000, () => fetchDirectory(tab), force, preview)
  );
  const groups = data ?? empty;
  const [filters, setFilters] = useState(defaults);
  const criteria = useMemo(
    () =>
      filters.section && !groups.some((g) => g.section === filters.section)
        ? { ...filters, section: '' }
        : filters,
    [groups, filters]
  );
  const results = useMemo(() => filterDirectory(groups, criteria), [groups, criteria]);
  return {
    groups,
    results,
    loading: refreshing,
    error,
    refresh,
    criteria,
    update: (changes: Partial<Criteria>) => setFilters({ ...criteria, ...changes }),
  };
}

function DirectorySelect({
  label,
  value,
  options,
  onChange,
  wide = false,
}: {
  label: string;
  value: string;
  options: [string, string][];
  onChange: (value: string) => void;
  wide?: boolean;
}) {
  // Index values allow the empty "all sections" option and arbitrary school names.
  const index = options.findIndex(([id]) => id === value);
  return (
    <Select value={String(index)} onValueChange={(v) => onChange(options[Number(v)][0])}>
      <SelectTrigger
        aria-label={label}
        className={cn(
          'border-border-strong bg-card h-11 min-w-0 gap-1 rounded-lg px-2 text-sm [&>span]:truncate [&>svg]:shrink-0',
          wide
            ? 'basis-full @xl:w-auto @xl:max-w-52 @xl:basis-auto'
            : 'flex-1 @xl:w-auto @xl:flex-none'
        )}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="start">
        {options.map(([, text], i) => (
          <SelectItem key={i} value={String(i)} className="max-w-80 wrap-anywhere">
            {text}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const count = (groups: Group[]) => groups.reduce((n, g) => n + g.members.length, 0);

export default function ClassPage() {
  const [tab, setTab] = useState<Tab>('students');
  const [compact, setCompact] = useState(false);
  const [addresses, setAddresses] = useState(false);
  const students = useDirectory('students');
  const staff = useDirectory('staff');
  const { groups, results, loading, error, refresh, criteria, update } =
    tab === 'students' ? students : staff;
  const { query, section, sort, contact } = criteria;
  const search = useRef<HTMLInputElement>(null);
  const total = count(groups);
  const shown = count(results);
  const filtered = !!(query.trim() || section || contact !== 'any');
  const label = tab === 'students' ? 'Students' : 'Staff';
  const sections = Array.from(new Set(groups.map((g) => g.section)));
  const reset = () => {
    update({ ...defaults, sort });
    search.current?.focus();
  };
  return (
    <Tabs.Root
      value={tab}
      onValueChange={(value) => setTab(value as Tab)}
      activationMode="automatic"
      className="h-full min-h-0 overflow-x-clip overflow-y-auto overscroll-y-contain"
    >
      <div className="@container mx-auto max-w-[96rem] space-y-4 p-4 md:p-6">
        <header className="card-base bg-brand-dim relative isolate overflow-hidden p-4 @sm:p-6">
          <Campus />
          <div className="relative w-fit space-y-4">
            <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
              <GraduationCap className="text-brand-strong size-7" aria-hidden />
              Class &amp; Staff
            </h1>
            <SegmentedTabs
              label="Directory"
              value={tab}
              options={[
                { value: 'students', label: 'Students', icon: Users },
                { value: 'staff', label: 'Staff', icon: Briefcase },
              ]}
            />
          </div>
        </header>
        <Tabs.Content
          value={tab}
          key={tab}
          className="focus-visible:outline-brand-strong motion-safe:animate-in motion-safe:fade-in space-y-4 rounded-lg focus-visible:outline-2 motion-safe:duration-200"
        >
          <div
            role="search"
            aria-label={'Search ' + label}
            className="flex flex-wrap items-center gap-2"
          >
            <div className="relative min-w-0 basis-full @4xl:flex-1">
              <Search
                aria-hidden
                className="text-muted-foreground pointer-events-none absolute top-3.5 left-3.5 size-4"
              />
              <Input
                ref={search}
                value={query}
                onChange={(e) => update({ query: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') update({ query: '' });
                }}
                aria-label={
                  tab === 'students'
                    ? 'Search students by name or email'
                    : 'Search staff by name, role, section or email'
                }
                placeholder={
                  tab === 'students' ? 'Search by name or email' : 'Search staff or roles'
                }
                className="bg-card border-border-strong h-11 px-10"
              />
              {query && (
                <Button
                  size="icon"
                  aria-label="Clear search"
                  variant="ghost"
                  className="absolute top-0 right-0 size-11"
                  onClick={() => {
                    update({ query: '' });
                    search.current?.focus();
                  }}
                >
                  <X />
                </Button>
              )}
            </div>
            {tab === 'staff' && sections.length > 1 && (
              <DirectorySelect
                wide
                label="Staff section"
                value={section}
                onChange={(section) => update({ section })}
                options={[['', 'All sections'], ...sections.map((s): [string, string] => [s, s])]}
              />
            )}
            <DirectorySelect
              label="Contact availability"
              value={contact}
              onChange={(value) => update({ contact: value as Criteria['contact'] })}
              options={
                tab === 'staff'
                  ? [
                      ['any', 'All contacts'],
                      ['email', 'With email'],
                      ['phone', 'With phone'],
                    ]
                  : [
                      ['any', 'All contacts'],
                      ['email', 'With email'],
                    ]
              }
            />
            <DirectorySelect
              label="Sort names within sections"
              value={sort}
              onChange={(value) => update({ sort: value as Criteria['sort'] })}
              options={[
                ['source', 'School order'],
                ['asc', 'Name A–Ö'],
                ['desc', 'Name Ö–A'],
              ]}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <p
                role="status"
                aria-atomic="true"
                className="text-muted-foreground text-sm tabular-nums"
              >
                {loading ? (
                  total ? (
                    'Refreshing…'
                  ) : (
                    'Loading…'
                  )
                ) : error && !total ? (
                  'Unavailable'
                ) : (
                  <>
                    <strong className="text-foreground font-semibold">{shown}</strong>
                    {filtered && ' of ' + total}{' '}
                    {tab === 'students'
                      ? total === 1
                        ? 'student'
                        : 'students'
                      : total === 1
                        ? 'staff entry'
                        : 'staff entries'}
                  </>
                )}
              </p>
              {filtered && (
                <Button onClick={reset} variant="link" className="text-brand-strong min-h-11 px-1">
                  Clear filters
                </Button>
              )}
            </div>
            <div className="ml-auto flex items-center gap-1">
              <Button
                size="icon"
                variant="ghost"
                aria-label="Refresh directory"
                title="Refresh directory"
                className="size-11"
                disabled={loading}
                onClick={refresh}
              >
                <RefreshCw className={cn(loading && 'motion-safe:animate-spin')} />
              </Button>
              <DropdownMenu
                onOpenChange={(open) => {
                  if (!open) setAddresses(false);
                }}
              >
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    aria-label="Download visible results"
                    title="Download visible results"
                    className="h-11 min-w-11 px-3"
                    disabled={!shown || loading || error}
                  >
                    <Download />
                    <span className="hidden @sm:inline">Download</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" aria-label="Download visible results">
                  {tab === 'students' && (
                    <>
                      <DropdownMenuCheckboxItem
                        checked={addresses}
                        onCheckedChange={(v) => setAddresses(v === true)}
                        onSelect={(e) => e.preventDefault()}
                      >
                        Include addresses
                      </DropdownMenuCheckboxItem>
                      <DropdownMenuSeparator />
                    </>
                  )}
                  {(Object.keys(formats) as Format[]).map((format) => (
                    <DropdownMenuItem
                      key={format}
                      onSelect={() =>
                        downloadDirectory(tab, results, format, tab === 'students' && addresses)
                      }
                    >
                      {formats[format][0]}
                      <span className="text-muted-foreground ml-auto pl-4 text-xs">.{format}</span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              <div
                role="group"
                aria-label="Directory layout"
                className="border-border bg-overlay flex rounded-xl border p-0.5"
              >
                {([false, true] as const).map((list) => (
                  <button
                    key={String(list)}
                    aria-label={list ? 'Compact list' : 'Card grid'}
                    title={list ? 'Compact list' : 'Card grid'}
                    aria-pressed={compact === list}
                    onClick={() => setCompact(list)}
                    className="focus-visible:outline-brand-strong text-muted-foreground aria-pressed:bg-brand-soft aria-pressed:text-foreground grid size-10 place-items-center rounded-lg focus-visible:outline-2 motion-safe:transition-colors"
                  >
                    {list ? <List className="size-4" /> : <LayoutGrid className="size-4" />}
                  </button>
                ))}
              </div>
            </div>
          </div>
          {error && (
            <div
              role="alert"
              className="card-base flex flex-wrap items-center justify-between gap-2 p-4 text-sm"
            >
              <span>
                {total
                  ? 'Refresh failed. Showing previous results.'
                  : 'Could not load ' + tab + '.'}
              </span>
              <Button variant="outline" onClick={refresh}>
                Try again
              </Button>
            </div>
          )}
          <div aria-busy={loading} className="space-y-5">
            {loading && !total ? (
              <div aria-hidden className="grid gap-3 @2xl:grid-cols-2 @5xl:grid-cols-3">
                {Array.from({ length: 6 }, (_, i) => (
                  <div key={i} className="skeleton h-20 rounded-xl motion-reduce:animate-none" />
                ))}
              </div>
            ) : !shown && !error ? (
              <div className="card-base space-y-3 px-4 py-10 text-center text-sm">
                <p>{filtered ? 'No matches in ' + label + '.' : 'No ' + tab + ' available.'}</p>
                {filtered && (
                  <Button variant="outline" onClick={reset}>
                    Show all {tab}
                  </Button>
                )}
              </div>
            ) : (
              results.map((g, index) => (
                <section key={g.section + index} aria-label={g.section || label}>
                  {g.section && (
                    <h2 className="mb-2 text-base font-semibold wrap-anywhere">
                      {g.section}{' '}
                      <span className="text-muted-foreground ml-1 text-sm font-normal">
                        {g.members.length}
                      </span>
                    </h2>
                  )}
                  <ul
                    className={
                      compact
                        ? 'card-base divide-border relative divide-y overflow-clip'
                        : 'grid gap-3 @2xl:grid-cols-2 @5xl:grid-cols-3 @[85rem]:grid-cols-4'
                    }
                  >
                    {g.members.map((person, i) => (
                      <Contact
                        key={person.name + ':' + i}
                        person={person}
                        section={g.section}
                        compact={compact}
                      />
                    ))}
                  </ul>
                </section>
              ))
            )}
          </div>
        </Tabs.Content>
      </div>
    </Tabs.Root>
  );
}
