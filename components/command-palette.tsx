'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  BarChart3,
  BookOpen,
  Bot,
  CalendarDays,
  Check,
  ChevronRight,
  Code2,
  Copy,
  FileText,
  Gift,
  GitPullRequest,
  GraduationCap,
  Layers,
  LayoutDashboard,
  LogOut,
  Megaphone,
  MessageSquare,
  Newspaper,
  Palette,
  Plus,
  Printer,
  Search,
  Send,
  Settings,
  Sparkles,
  StickyNote,
  Timer,
  Trophy,
  UserCircle,
  Users,
  UtensilsCrossed,
} from 'lucide-react';

import { useAuth } from '@/lib/auth-context';
import { readCache, useCachedResource } from '@/lib/cache';
import {
  fetchSubjectDirectory,
  fetchSubjects,
  SUBJECTS_KEY,
  type Subject,
} from '@/lib/cache/subjects';
import { useCommandActions } from '@/lib/command-actions';
import { createDraftNote } from '@/lib/create-draft-note';
import { useNotificationCenter } from '@/lib/notification-context';
import { THEMES, useAppTheme, type AccentColor } from '@/lib/theme-context';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from '@/components/ui/command';
import { StudyCommands, type StudyView } from '@/components/study-commands';

export const COMMAND_PALETTE_EVENT = 'ssp:open-command-palette';

export function triggerCommandPalette(view: 'main' | 'subjects' = 'main') {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(COMMAND_PALETTE_EVENT, { detail: view }));
  }
}

interface CommandPaletteProps {
  onAiOpen?: () => void;
  onChangelogOpen?: () => void;
}

const ACCENT_OPTIONS: { id: AccentColor; label: string; color: string }[] = [
  { id: 'violet', label: 'Violet', color: '#a855f7' },
  { id: 'blue', label: 'Blue', color: '#3b82f6' },
  { id: 'sky', label: 'Sky', color: '#0284c7' },
  { id: 'emerald', label: 'Emerald', color: '#10b981' },
  { id: 'lime', label: 'Lime', color: '#84cc16' },
  { id: 'amber', label: 'Amber', color: '#f59e0b' },
  { id: 'orange', label: 'Orange', color: '#f97316' },
  { id: 'red', label: 'Red', color: '#ef4444' },
  { id: 'pink', label: 'Pink', color: '#ec4899' },
];

function SubjectCommands({
  browse,
  search,
  onSelect,
  onSpace,
}: {
  onSpace: (id: Subject['id']) => void;
  browse: boolean;
  search: string;
  onSelect: (id: Subject['id']) => void;
}) {
  const { data, loading, error, refresh } = useCachedResource(SUBJECTS_KEY, fetchSubjects);
  // Only browsing subjects should trigger the more expensive teacher lookup.
  const { data: directory } = useCachedResource(
    'subjects:directory',
    browse
      ? fetchSubjectDirectory
      : async () => readCache<Subject[]>('subjects:directory')?.data ?? []
  );
  if (!browse && !search.trim()) return null;
  if (loading)
    return browse ? (
      <p role="status" className="p-4 text-sm">
        Loading subjects…
      </p>
    ) : null;
  if (error && !data)
    return browse ? (
      <button className="min-h-11 px-4 text-sm" onClick={refresh}>
        Retry loading subjects
      </button>
    ) : null;
  const teachers = new Map(directory?.map((s) => [String(s.id), s.teachers]));
  return (
    <>
      {browse && <CommandEmpty>No matching subjects.</CommandEmpty>}
      <CommandGroup heading="Subjects">
        {[...(data ?? [])]
          .sort((a, b) => a.subject.localeCompare(b.subject, 'sv'))
          .map((s) => {
            const names = (teachers.get(String(s.id)) ?? s.teachers ?? [])
              .map((t) => [t.firstName, t.lastName].join(' '))
              .join(', ');
            const folded = (s.subject + ' ' + names).normalize('NFD').replace(/\p{M}/gu, '');
            // cmdk registers keywords on mount. Re-index when teacher details arrive.
            return (
              <CommandItem
                key={JSON.stringify([s.id, names])}
                value={s.subject + ' ' + s.id}
                keywords={[names, folded]}
                onSelect={() => onSelect(s.id)}
              >
                <span
                  aria-hidden
                  className="bg-brand mx-1 size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: s.color }}
                />
                <span className="min-w-0 flex-1 font-medium wrap-anywhere">
                  {s.subject}
                  {names && (
                    <span className="text-muted-foreground block truncate text-xs font-normal">
                      {names}
                    </span>
                  )}
                </span>
                <ChevronRight className="text-muted-foreground" />
              </CommandItem>
            );
          })}
      </CommandGroup>
      {!browse && search.trim() && (
        <CommandGroup heading="Spaces">
          {data?.map((s) => (
            <CommandItem
              key={s.id}
              value={'open space ' + s.subject + ' ' + s.id}
              onSelect={() => onSpace(s.id)}
            >
              <BookOpen />
              Open {s.subject} Space
            </CommandItem>
          ))}
        </CommandGroup>
      )}
    </>
  );
}

export function CommandPalette({ onAiOpen, onChangelogOpen }: CommandPaletteProps) {
  const [open, setIsOpen] = React.useState(false);
  const [search, setSearch] = React.useState('');
  const [subView, setSubView] = React.useState<
    'main' | 'themes' | 'accents' | 'subjects' | StudyView
  >('main');
  const studyView =
    subView === 'notes' || subView === 'decks' || subView === 'study' ? subView : null;
  const creatingNote = React.useRef(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const router = useRouter();
  const { session, logout } = useAuth();
  const { theme, accent, setTheme, setAccent } = useAppTheme();
  const notificationCenter = useNotificationCenter();
  const contextualActions = useCommandActions();
  const visibleContextualActions = contextualActions.filter(
    (action) => action.group !== 'Conversations' || search.trim().length >= 2
  );

  const setOpen = React.useCallback((value: boolean | ((previous: boolean) => boolean)) => {
    setIsOpen((previous) => (typeof value === 'function' ? value(previous) : value));
    setSubView('main');
    setSearch('');
  }, []);

  // Global keyboard shortcut: Cmd+K / Ctrl+K and '/' outside of inputs
  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable);

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
        return;
      }

      if (e.key === '/' && !isInput && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setOpen(true);
        return;
      }

      // Handle backspace navigation in subviews if search is empty
      if (e.key === 'Backspace' && search === '' && subView !== 'main') {
        e.preventDefault();
        setSubView('main');
      }
    };

    const handleCustomOpen = (event: Event) => {
      setOpen(true);
      if (event instanceof CustomEvent && event.detail === 'subjects') setSubView('subjects');
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener(COMMAND_PALETTE_EVENT, handleCustomOpen);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener(COMMAND_PALETTE_EVENT, handleCustomOpen);
    };
  }, [search, subView, setOpen]);

  const runCommand = React.useCallback(
    (command: () => void) => {
      setOpen(false);
      // Slight tick to let dialog close smoothly before triggering navigation
      setTimeout(() => {
        command();
      }, 10);
    },
    [setOpen]
  );

  async function newNote() {
    if (creatingNote.current) return;
    creatingNote.current = true;
    try {
      const { note } = await createDraftNote();
      router.push('/notes?id=' + encodeURIComponent(note.id));
    } catch {
      notificationCenter.error('Could not create note', 'Please try again.');
    } finally {
      creatingNote.current = false;
    }
  }

  const handleCopyLink = React.useCallback(() => {
    if (typeof window !== 'undefined') {
      navigator.clipboard.writeText(window.location.href);
      notificationCenter.success('Link copied', 'Current page URL copied to clipboard.');
    }
  }, [notificationCenter]);

  const handleCopyReferral = React.useCallback(() => {
    if (typeof window !== 'undefined') {
      const refCode = session?.username ?? '';
      const url = `${window.location.origin}/join?ref=${refCode}`;
      navigator.clipboard.writeText(url);
      notificationCenter.success('Referral link copied', 'Share with classmates to earn points!');
    }
  }, [session?.username, notificationCenter]);

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <div className="relative flex items-center">
        {subView !== 'main' && (
          <button
            onClick={() => {
              setSubView('main');
              setSearch('');
              inputRef.current?.focus();
            }}
            className="text-muted-foreground hover:bg-muted hover:text-foreground ml-2 flex min-h-11 items-center gap-1 rounded-lg px-2 py-2 text-xs font-medium transition-colors"
            title="Back to all commands"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="capitalize">{subView}</span>
          </button>
        )}
        <CommandInput
          ref={inputRef}
          aria-label={subView === 'subjects' ? 'Search subjects or teachers' : 'Search commands'}
          value={search}
          onValueChange={setSearch}
          placeholder={
            subView === 'themes'
              ? 'Search theme presets (e.g. Midnight, Ocean, Plum)...'
              : subView === 'accents'
                ? 'Search accent colors (e.g. Violet, Sky, Emerald)...'
                : subView === 'subjects'
                  ? 'Subject or teacher'
                  : studyView
                    ? studyView === 'notes'
                      ? 'Find a note'
                      : 'Find a deck'
                    : 'Search pages, notes, decks and actions…'
          }
          className="pr-12"
          wrapperClassName="min-w-0 flex-1"
        />
      </div>

      <CommandList>
        {subView !== 'subjects' && !studyView && (
          <CommandEmpty>
            <div className="flex flex-col items-center justify-center py-6 text-center">
              <Search className="text-muted-foreground/40 mb-2 h-8 w-8 stroke-[1.5]" />
              <p className="text-foreground text-sm font-medium">No matching results found</p>
              <p className="text-muted-foreground mt-0.5 text-xs">
                Try searching for &quot;Schedule&quot;, &quot;Lunch&quot;, &quot;AI&quot;, or
                &quot;Theme&quot;
              </p>
            </div>
          </CommandEmpty>
        )}
        {open && (subView === 'main' || subView === 'subjects') && (
          <SubjectCommands
            key={subView}
            browse={subView === 'subjects'}
            search={search}
            onSpace={(id) => runCommand(() => router.push('/spaces?subject=' + id))}
            onSelect={(id) => runCommand(() => router.push('/subjects/' + id))}
          />
        )}

        {open &&
          session &&
          (studyView || (subView === 'main' && search.trim().length >= 2)) &&
          (studyView ? [studyView] : (['notes', 'decks'] as const)).map((view) => (
            <StudyCommands
              key={session.userId + view}
              view={view}
              browse={!!studyView}
              navigate={(href) => runCommand(() => router.push(href))}
            />
          ))}
        {/*  THEMES SUBVIEW  */}
        {subView === 'themes' && (
          <CommandGroup heading="Select Theme Preset">
            {THEMES.map((t) => {
              const isCurrent = theme === t.id;
              return (
                <CommandItem
                  key={t.id}
                  value={`theme ${t.label} ${t.id}`}
                  onSelect={() => {
                    setTheme(t.id);
                    notificationCenter.success(`Theme updated`, `Theme changed to ${t.label}.`);
                    setOpen(false);
                  }}
                  className="flex items-center justify-between"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="border-border/60 size-4 shrink-0 rounded-full border shadow-sm"
                      style={{ background: t.bg }}
                    />
                    <span className="font-medium">{t.label}</span>
                  </div>
                  {isCurrent && (
                    <span className="text-brand flex items-center gap-1 text-xs font-medium">
                      Active
                      <Check className="h-3.5 w-3.5" />
                    </span>
                  )}
                </CommandItem>
              );
            })}
          </CommandGroup>
        )}

        {/*  ACCENTS SUBVIEW  */}
        {subView === 'accents' && (
          <CommandGroup heading="Select Accent Color">
            {ACCENT_OPTIONS.map((a) => {
              const isCurrent = accent === a.id;
              return (
                <CommandItem
                  key={a.id}
                  value={`accent ${a.label} ${a.id}`}
                  onSelect={() => {
                    setAccent(a.id);
                    notificationCenter.success(`Accent color updated`, `Accent set to ${a.label}.`);
                    setOpen(false);
                  }}
                  className="flex items-center justify-between"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="border-border/40 size-4 shrink-0 rounded-full border shadow-sm"
                      style={{ background: a.color }}
                    />
                    <span className="font-medium">{a.label}</span>
                  </div>
                  {isCurrent && (
                    <span className="text-brand flex items-center gap-1 text-xs font-medium">
                      Active
                      <Check className="h-3.5 w-3.5" />
                    </span>
                  )}
                </CommandItem>
              );
            })}
          </CommandGroup>
        )}

        {/*  MAIN VIEW  */}
        {subView === 'main' && (
          <>
            {[...new Set(visibleContextualActions.map((action) => action.group))].map((group) => (
              <CommandGroup key={group} heading={group}>
                {visibleContextualActions
                  .filter((action) => action.group === group)
                  .map((action) => (
                    <CommandItem
                      key={action.id}
                      value={`${action.id} ${action.label} ${action.keywords ?? ''} ${action.group === 'Notes' || action.group === 'Current deck' ? '' : (action.description ?? '')}`}
                      disabled={action.disabled}
                      onSelect={() => runCommand(action.run)}
                    >
                      <action.icon className="text-muted-foreground size-4 shrink-0" />
                      <div className="flex min-w-0 flex-col">
                        <span className="font-medium">{action.label}</span>
                        {action.description && (
                          <span className="text-muted-foreground truncate text-xs">
                            {action.description}
                          </span>
                        )}
                      </div>
                    </CommandItem>
                  ))}
              </CommandGroup>
            ))}
            <CommandGroup heading="Create">
              {!contextualActions.some((action) => action.id === 'new-note') && (
                <CommandItem
                  value="new note create draft write memo"
                  onSelect={() => runCommand(newNote)}
                >
                  <Plus /> Create new note
                </CommandItem>
              )}
              {[
                {
                  label: 'New flashcard deck',
                  keywords: 'create study cards',
                  icon: Layers,
                  href: '/flashcards?action=new',
                },
                {
                  label: 'New schedule event',
                  keywords: 'add create calendar appointment',
                  icon: CalendarDays,
                  href: '/schedule?action=event',
                },
                {
                  label: 'New countdown',
                  keywords: 'create timer deadline',
                  icon: Timer,
                  href: '/countdown?action=new',
                },
              ].map(({ label, keywords, icon: Icon, href }) => (
                <CommandItem
                  key={href}
                  value={label}
                  keywords={[keywords]}
                  onSelect={() => runCommand(() => router.push(href))}
                >
                  <Icon /> {label}
                </CommandItem>
              ))}
            </CommandGroup>
            <CommandGroup heading="Study">
              {(
                [
                  {
                    view: 'notes',
                    label: 'Open a note',
                    keywords: 'browse find search notebook',
                    icon: StickyNote,
                  },
                  {
                    view: 'decks',
                    label: 'Open a flashcard deck',
                    keywords: 'browse find search cards',
                    icon: Layers,
                  },
                  {
                    view: 'study',
                    label: 'Study a deck',
                    keywords: 'review practice flashcards quiz',
                    icon: BookOpen,
                  },
                ] as const
              ).map(({ view, label, keywords, icon: Icon }) => (
                <CommandItem
                  key={view}
                  value={label}
                  keywords={[keywords]}
                  onSelect={() => {
                    setSubView(view);
                    setSearch('');
                    inputRef.current?.focus();
                  }}
                >
                  <Icon /> {label} <ChevronRight className="ml-auto" />
                </CommandItem>
              ))}
            </CommandGroup>
            {/* Universal Page Navigation */}
            <CommandGroup heading="Navigation">
              <CommandItem
                value="dashboard home overview widgets"
                onSelect={() => runCommand(() => router.push('/dashboard'))}
              >
                <div className="text-muted-foreground flex size-5 shrink-0 items-center justify-center">
                  <LayoutDashboard className="h-4 w-4" />
                </div>
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">Dashboard</span>
                  <span className="text-muted-foreground text-xs">
                    Overview, timetable preview & widgets
                  </span>
                </div>
                <CommandShortcut>Alt+1</CommandShortcut>
              </CommandItem>

              <CommandItem
                value="schedule timetable classes lessons calendar"
                onSelect={() => runCommand(() => router.push('/schedule'))}
              >
                <div className="text-muted-foreground flex size-5 shrink-0 items-center justify-center">
                  <CalendarDays className="h-4 w-4" />
                </div>
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">Schedule</span>
                  <span className="text-muted-foreground text-xs">
                    Weekly lessons, rooms and teacher times
                  </span>
                </div>
                <CommandShortcut>Alt+2</CommandShortcut>
              </CommandItem>

              <CommandItem
                value="lunch menu food meals cafeteria"
                onSelect={() => runCommand(() => router.push('/lunch'))}
              >
                <div className="text-muted-foreground flex size-5 shrink-0 items-center justify-center">
                  <UtensilsCrossed className="h-4 w-4" />
                </div>
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">Lunch Menu</span>
                  <span className="text-muted-foreground text-xs">
                    Today and weekly school lunch menu
                  </span>
                </div>
                <CommandShortcut>Alt+3</CommandShortcut>
              </CommandItem>

              <CommandItem
                value="news announcements bulletins posts"
                onSelect={() => runCommand(() => router.push('/news'))}
              >
                <div className="text-muted-foreground flex size-5 shrink-0 items-center justify-center">
                  <Newspaper className="h-4 w-4" />
                </div>
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">News & Bulletins</span>
                  <span className="text-muted-foreground text-xs">
                    School updates and attachments
                  </span>
                </div>
                <CommandShortcut>Alt+4</CommandShortcut>
              </CommandItem>

              <CommandItem
                value="spaces subject board current lesson"
                onSelect={() => runCommand(() => router.push('/spaces'))}
              >
                <BookOpen />
                Spaces<CommandShortcut>Alt+S</CommandShortcut>
              </CommandItem>
              <CommandItem
                value="quick capture reminder note task flashcard"
                onSelect={() =>
                  runCommand(() => window.dispatchEvent(new CustomEvent('spaces-capture')))
                }
              >
                <BookOpen />
                Quick capture
              </CommandItem>
              <CommandItem
                value="resume space continue working"
                onSelect={() => runCommand(() => router.push('/spaces?resume=1'))}
              >
                <BookOpen />
                Continue working
              </CommandItem>
              <CommandItem
                value="subjects courses results assignments tests"
                onSelect={() => runCommand(() => router.push('/subjects'))}
              >
                <div className="text-muted-foreground flex size-5 shrink-0 items-center justify-center">
                  <BookOpen className="h-4 w-4" />
                </div>
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">Subjects & Courses</span>
                  <span className="text-muted-foreground text-xs">
                    Grades, assignment criteria and results
                  </span>
                </div>
                <CommandShortcut>Alt+5</CommandShortcut>
              </CommandItem>
              <CommandItem
                value="switch subject browse courses teacher"
                onSelect={() => {
                  setSearch('');
                  setSubView('subjects');
                  inputRef.current?.focus();
                }}
              >
                <GraduationCap className="text-muted-foreground" />
                <span className="flex-1 font-medium">Switch subject</span>
                <ChevronRight className="text-muted-foreground" />
              </CommandItem>

              <CommandItem
                value="countdown breaks holidays exams vacation summer"
                onSelect={() => runCommand(() => router.push('/countdown'))}
              >
                <div className="text-muted-foreground flex size-5 shrink-0 items-center justify-center">
                  <Timer className="h-4 w-4" />
                </div>
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">Countdown</span>
                  <span className="text-muted-foreground text-xs">
                    Break, holiday and graduation timers
                  </span>
                </div>
                <CommandShortcut>Alt+6</CommandShortcut>
              </CommandItem>

              <CommandItem
                value="class staff classmates mentors teachers directory"
                onSelect={() => runCommand(() => router.push('/class'))}
              >
                <div className="text-muted-foreground flex size-5 shrink-0 items-center justify-center">
                  <GraduationCap className="h-4 w-4" />
                </div>
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">Class & Staff</span>
                  <span className="text-muted-foreground text-xs">
                    Classmates list, mentors and educators
                  </span>
                </div>
                <CommandShortcut>Alt+7</CommandShortcut>
              </CommandItem>

              <CommandItem
                value="final grades betyg merit points statistics predictions"
                onSelect={() => runCommand(() => router.push('/final-grades'))}
              >
                <div className="text-muted-foreground flex size-5 shrink-0 items-center justify-center">
                  <Trophy className="h-4 w-4" />
                </div>
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">Final Grades</span>
                  <span className="text-muted-foreground text-xs">
                    Merit points calculator & grade tracker
                  </span>
                </div>
                <CommandShortcut>Alt+8</CommandShortcut>
              </CommandItem>

              <CommandItem
                value="notes editor notebook study memos"
                onSelect={() => runCommand(() => router.push('/notes'))}
              >
                <div className="text-muted-foreground flex size-5 shrink-0 items-center justify-center">
                  <StickyNote className="h-4 w-4" />
                </div>
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">Notes</span>
                  <span className="text-muted-foreground text-xs">
                    Personal notes and markdown editor
                  </span>
                </div>
                <CommandShortcut>Alt+N</CommandShortcut>
              </CommandItem>

              <CommandItem
                value="flashcards study review spaced repetition quiz"
                onSelect={() => runCommand(() => router.push('/flashcards'))}
              >
                <div className="text-muted-foreground flex size-5 shrink-0 items-center justify-center">
                  <Layers className="h-4 w-4" />
                </div>
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">Flashcards</span>
                  <span className="text-muted-foreground text-xs">Interactive revision decks</span>
                </div>
                <CommandShortcut>Alt+K</CommandShortcut>
              </CommandItem>

              <CommandItem
                value="messages inbox conversations mail"
                onSelect={() => runCommand(() => router.push('/messages'))}
              >
                <div className="text-muted-foreground flex size-5 shrink-0 items-center justify-center">
                  <MessageSquare className="h-4 w-4" />
                </div>
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">Messages</span>
                  <span className="text-muted-foreground text-xs">
                    Direct messages, study groups and voice calls
                  </span>
                </div>
                <CommandShortcut>Alt+M</CommandShortcut>
              </CommandItem>

              <CommandItem
                value="people user search students directory"
                onSelect={() => runCommand(() => router.push('/people'))}
              >
                <div className="text-muted-foreground flex size-5 shrink-0 items-center justify-center">
                  <Users className="h-4 w-4" />
                </div>
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">People</span>
                  <span className="text-muted-foreground text-xs">Search students and faculty</span>
                </div>
                <CommandShortcut>Alt+U</CommandShortcut>
              </CommandItem>

              <CommandItem
                value="referrals rewards points invite leaderboard"
                onSelect={() => runCommand(() => router.push('/referrals'))}
              >
                <div className="text-muted-foreground flex size-5 shrink-0 items-center justify-center">
                  <Gift className="h-4 w-4" />
                </div>
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">Referrals</span>
                  <span className="text-muted-foreground text-xs">
                    Invites, leaderboard and perks
                  </span>
                </div>
                <CommandShortcut>Alt+R</CommandShortcut>
              </CommandItem>

              <CommandItem
                value="profile account user passkeys security"
                onSelect={() => runCommand(() => router.push('/profile'))}
              >
                <div className="text-muted-foreground flex size-5 shrink-0 items-center justify-center">
                  <UserCircle className="h-4 w-4" />
                </div>
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">Profile</span>
                  <span className="text-muted-foreground text-xs">
                    Account info, school info and passkeys
                  </span>
                </div>
                <CommandShortcut>Alt+P</CommandShortcut>
              </CommandItem>

              <CommandItem
                value="settings preferences appearance options themes"
                onSelect={() => runCommand(() => router.push('/settings'))}
              >
                <div className="text-muted-foreground flex size-5 shrink-0 items-center justify-center">
                  <Settings className="h-4 w-4" />
                </div>
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">Settings</span>
                  <span className="text-muted-foreground text-xs">
                    App preferences, theme and account
                  </span>
                </div>
                <CommandShortcut>Alt+,</CommandShortcut>
              </CommandItem>

              <CommandItem
                value="feedback bugs report issues suggest features"
                onSelect={() => runCommand(() => router.push('/feedback'))}
              >
                <div className="text-muted-foreground flex size-5 shrink-0 items-center justify-center">
                  <GitPullRequest className="h-4 w-4" />
                </div>
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">Feedback</span>
                  <span className="text-muted-foreground text-xs">
                    Submit feedback or report an issue
                  </span>
                </div>
                <CommandShortcut>Alt+F</CommandShortcut>
              </CommandItem>
            </CommandGroup>

            <CommandSeparator />

            {/* Quick Actions */}
            <CommandGroup heading="Quick Actions">
              <CommandItem
                value="new group chat create conversation study classmates"
                onSelect={() => runCommand(() => router.push('/messages?action=group'))}
              >
                <Users className="text-muted-foreground size-4" />
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">Create group chat</span>
                  <span className="text-muted-foreground text-xs">
                    Start a conversation with your classmates
                  </span>
                </div>
              </CommandItem>
              <CommandItem
                value="ai assistant chat ask help bot"
                onSelect={() => runCommand(() => onAiOpen?.())}
              >
                <div className="bg-brand-soft text-brand flex size-7 items-center justify-center rounded-lg">
                  <Bot className="h-4 w-4" />
                </div>
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">Ask AI Assistant</span>
                  <span className="text-muted-foreground text-xs">
                    Get homework help, summarize news & notes
                  </span>
                </div>
                <CommandShortcut>Alt+A</CommandShortcut>
              </CommandItem>

              <CommandItem
                value="compose message send chat teacher student"
                onSelect={() => runCommand(() => router.push('/messages?compose=true'))}
              >
                <div className="bg-muted/80 text-foreground flex size-7 items-center justify-center rounded-lg">
                  <Send className="h-4 w-4" />
                </div>
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">Compose Message</span>
                  <span className="text-muted-foreground text-xs">
                    Send a direct message or reply
                  </span>
                </div>
              </CommandItem>

              <CommandItem
                value="export schedule calendar ics download"
                onSelect={() => runCommand(() => router.push('/schedule?action=export'))}
              >
                <CalendarDays /> Export personal calendar
              </CommandItem>
              <CommandItem
                value="print schedule export pdf timetable"
                onSelect={() => runCommand(() => router.push('/schedule?print=true'))}
              >
                <div className="bg-muted/80 text-foreground flex size-7 items-center justify-center rounded-lg">
                  <Printer className="h-4 w-4" />
                </div>
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">Print Schedule</span>
                  <span className="text-muted-foreground text-xs">
                    Clean printable or PDF export
                  </span>
                </div>
              </CommandItem>

              <CommandItem
                value="copy page link url share"
                onSelect={() => runCommand(handleCopyLink)}
              >
                <div className="bg-muted/80 text-foreground flex size-7 items-center justify-center rounded-lg">
                  <Copy className="h-4 w-4" />
                </div>
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">Copy Page Link</span>
                  <span className="text-muted-foreground text-xs">
                    Copy current URL to clipboard
                  </span>
                </div>
              </CommandItem>

              <CommandItem
                value="copy referral link invite classmates share code"
                onSelect={() => runCommand(handleCopyReferral)}
              >
                <div className="bg-muted/80 text-foreground flex size-7 items-center justify-center rounded-lg">
                  <Gift className="h-4 w-4" />
                </div>
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">Copy Referral Link</span>
                  <span className="text-muted-foreground text-xs">
                    Invite friends and earn rewards
                  </span>
                </div>
              </CommandItem>
            </CommandGroup>

            <CommandSeparator />
            {/* Appearance & Themes */}
            <CommandGroup heading="Appearance">
              <CommandItem
                value="change switch theme colors midnight abyss dim ocean slate"
                onSelect={() => {
                  setSubView('themes');
                  setSearch('');
                }}
              >
                <div className="text-muted-foreground flex size-5 shrink-0 items-center justify-center">
                  <Palette className="h-4 w-4" />
                </div>
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">Switch Theme Preset...</span>
                  <span className="text-muted-foreground text-xs">
                    Current: <span className="text-foreground font-medium capitalize">{theme}</span>
                  </span>
                </div>
                <ChevronRight className="text-muted-foreground/60 ml-auto h-4 w-4" />
              </CommandItem>

              <CommandItem
                value="change accent color violet emerald blue orange amber"
                onSelect={() => {
                  setSubView('accents');
                  setSearch('');
                }}
              >
                <div className="text-muted-foreground flex size-5 shrink-0 items-center justify-center">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">Switch Accent Color...</span>
                  <span className="text-muted-foreground text-xs">
                    Current:{' '}
                    <span className="text-foreground font-medium capitalize">{accent}</span>
                  </span>
                </div>
                <ChevronRight className="text-muted-foreground/60 ml-auto h-4 w-4" />
              </CommandItem>
            </CommandGroup>

            <CommandSeparator />

            {/* General & About */}
            <CommandGroup heading="About & Community">
              <CommandItem
                value="changelog release notes what is new updates"
                onSelect={() =>
                  runCommand(() => {
                    if (onChangelogOpen) {
                      onChangelogOpen();
                    } else {
                      router.push('/changelog');
                    }
                  })
                }
              >
                <div className="text-muted-foreground flex size-5 shrink-0 items-center justify-center">
                  <Megaphone className="h-4 w-4" />
                </div>
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">What&apos;s New (Changelog)</span>
                  <span className="text-muted-foreground text-xs">
                    Recent changes and version history
                  </span>
                </div>
              </CommandItem>

              <CommandItem
                value="stats platform telemetry usage"
                onSelect={() => runCommand(() => router.push('/stats'))}
              >
                <div className="text-muted-foreground flex size-5 shrink-0 items-center justify-center">
                  <BarChart3 className="h-4 w-4" />
                </div>
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">Platform Statistics</span>
                  <span className="text-muted-foreground text-xs">
                    Live SchoolSoft+ usage metrics
                  </span>
                </div>
              </CommandItem>

              <CommandItem
                value="open source github code repo contribute"
                onSelect={() => runCommand(() => router.push('/open-source'))}
              >
                <div className="text-muted-foreground flex size-5 shrink-0 items-center justify-center">
                  <Code2 className="h-4 w-4" />
                </div>
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">Open Source</span>
                  <span className="text-muted-foreground text-xs">
                    Source code repository & contributions
                  </span>
                </div>
              </CommandItem>

              <CommandItem
                value="terms privacy policy legal"
                onSelect={() => runCommand(() => router.push('/terms'))}
              >
                <div className="text-muted-foreground flex size-5 shrink-0 items-center justify-center">
                  <FileText className="h-4 w-4" />
                </div>
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">Terms & Privacy</span>
                  <span className="text-muted-foreground text-xs">
                    Terms of service and privacy statement
                  </span>
                </div>
              </CommandItem>

              <CommandItem
                value="sign out logout disconnect account"
                onSelect={() => runCommand(() => logout())}
                className="text-destructive data-[selected=true]:text-destructive"
              >
                <div className="text-destructive flex size-5 shrink-0 items-center justify-center">
                  <LogOut className="h-4 w-4" />
                </div>
                <div className="flex min-w-0 flex-col">
                  <span className="font-medium">Sign Out</span>
                  <span className="text-muted-foreground text-xs">
                    Exit current SchoolSoft+ session
                  </span>
                </div>
                <CommandShortcut>Alt+Q</CommandShortcut>
              </CommandItem>
            </CommandGroup>
          </>
        )}
      </CommandList>

      <div className="border-border text-muted-foreground flex shrink-0 items-center justify-between gap-3 border-t px-4 py-3 text-xs">
        <span>SchoolSoft+</span>
        <span className="sm:hidden">Pages, actions &amp; appearance</span>
        <span className="hidden sm:inline">
          Arrow keys to navigate. Enter to select. Esc to close.
        </span>
      </div>
    </CommandDialog>
  );
}
