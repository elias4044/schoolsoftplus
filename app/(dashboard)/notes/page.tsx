'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Archive,
  FileText,
  Globe,
  Loader2,
  MessageSquare,
  Plus,
  Search,
  StickyNote,
  Upload,
  X,
} from 'lucide-react';

import { apiFetch } from '@/lib/api-client';
import { useRegisterCommandActions } from '@/lib/command-actions';
import { createDraftNote } from '@/lib/create-draft-note';
import { useNotificationCenter } from '@/lib/notification-context';
import { useCachedResource } from '@/lib/cache';
import { fetchSubjects, SUBJECTS_KEY } from '@/lib/cache/subjects';
import { subjectOptions } from '@/lib/spaces/lessons';
import { cn } from '@/lib/utils';
import NoteEditor, { type Note } from '@/components/NoteEditor';
import { PageCommand } from '@/components/page-command';
import ShareConversationPicker, { type ShareCardRef } from '@/components/ShareConversationPicker';
import type { NoteStatus } from '@/app/api/lib/notesDb';

const STATUS_ICON: Record<NoteStatus, React.ElementType> = {
  draft: FileText,
  published: Globe,
  archived: Archive,
};
const STATUS_COLOR: Record<NoteStatus, string> = {
  draft: 'oklch(0.75 0.10 80)',
  published: 'oklch(0.72 0.18 148)',
  archived: 'oklch(0.55 0.02 260)',
};

function stripMd(md: string) {
  return md
    .replace(/[#*_`~>[\]!]/g, '')
    .replace(/\(.*?\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export default function NotesPage() {
  return (
    <Suspense
      fallback={
        <p role="status" className="text-muted-foreground p-4 text-sm">
          Loading notes...
        </p>
      }
    >
      <NotesPageContent />
    </Suspense>
  );
}

function NotesPageContent() {
  const notifications = useNotificationCenter();
  const linkedNoteId = useSearchParams().get('id');
  const [notes, setNotes] = useState<Note[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [mobileView, setMobileView] = useState<'list' | 'editor'>('list');
  const [shareCard, setShareCard] = useState<ShareCardRef | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  function openSharePicker(note: Note) {
    setShareCard({
      type: 'note',
      noteId: note.id,
      noteTitle: note.title || 'Untitled',
      notePreview: stripMd(note.content).slice(0, 200) || undefined,
      noteStatus: note.status,
    });
  }

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ notes: Note[] }>('/api/notes')
      .then((response) => {
        if (cancelled) return;
        const loadedNotes = Array.isArray(response.notes) ? response.notes : [];
        const linkedNote = loadedNotes.find((note) => note.id === linkedNoteId);

        setNotes(loadedNotes);
        setSelected(linkedNote?.id ?? loadedNotes[0]?.id ?? null);
        setMobileView(linkedNote ? 'editor' : 'list');
      })
      .catch((error) => console.error('Could not load notes', error))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [linkedNoteId]);

  const catalog = useCachedResource(SUBJECTS_KEY, fetchSubjects);
  const names = subjectOptions(catalog.data ?? []);
  const filtered = notes.filter(
    (n) =>
      names[String(n.subjectId)]?.toLowerCase().includes(search.toLowerCase()) ||
      n.title.toLowerCase().includes(search.toLowerCase()) ||
      stripMd(n.content).toLowerCase().includes(search.toLowerCase())
  );

  const createNote = async () => {
    if (creating) return;
    setCreating(true);
    try {
      const res = await createDraftNote();
      setSearch('');
      setNotes((n) => [res.note, ...n]);
      setSelected(res.note.id);
      setMobileView('editor');
    } catch {
      notifications.error('Could not create note', 'Please try again.');
    } finally {
      setCreating(false);
    }
  };

  const handleUpdate = (updated: Note) => {
    setNotes((ns) => ns.map((n) => (n.id === updated.id ? updated : n)));
  };

  const handleDelete = (id: string) => {
    const remaining = notes.filter((n) => n.id !== id);
    setNotes(remaining);
    setSelected(remaining[0]?.id ?? null);
    setMobileView('list');
  };

  const duplicateNote = async (note: Note) => {
    try {
      const res = await apiFetch<{ note: Note }>('/api/notes', {
        method: 'POST',
        body: JSON.stringify({
          title: `${note.title || 'Untitled'} (copy)`,
          content: note.content,
          subjectId: note.subjectId,
          status: 'draft' as NoteStatus,
        }) as unknown as BodyInit,
      });
      setNotes((n) => [res.note, ...n]);
      setSelected(res.note.id);
      setMobileView('editor');
    } catch {
      notifications.error('Could not duplicate note');
    }
  };

  const handleImportFile = async (file: File) => {
    const text = await file.text();
    const lines = text.split('\n');
    const firstLine = lines.find((l) => l.trim()) ?? '';
    const title =
      firstLine.replace(/^#+\s*/, '').trim() || file.name.replace(/\.(md|txt|markdown)$/i, '');
    try {
      const res = await apiFetch<{ note: Note }>('/api/notes', {
        method: 'POST',
        body: JSON.stringify({
          title,
          content: text,
          status: 'draft' as NoteStatus,
        }) as unknown as BodyInit,
      });
      setNotes((n) => [res.note, ...n]);
      setSelected(res.note.id);
      setMobileView('editor');
    } catch {
      notifications.error('Could not import note');
    }
  };

  const selectNote = useCallback((id: string) => {
    setSelected(id);
    setMobileView('editor');
  }, []);

  const activeNote = notes.find((n) => n.id === selected) ?? null;

  useRegisterCommandActions('notes', [
    {
      id: 'new-note',
      label: 'Create new note',
      keywords: 'draft write memo',
      group: 'Notes',
      icon: Plus,
      disabled: loading || creating,
      run: createNote,
    },
    {
      id: 'find-note',
      label: 'Search note contents',
      group: 'Notes',
      icon: Search,
      run: () => {
        setMobileView('list');
        requestAnimationFrame(() => searchRef.current?.focus());
      },
    },
    {
      id: 'import-note',
      label: 'Import a Markdown or text file',
      keywords: 'note upload txt md',
      group: 'Notes',
      icon: Upload,
      disabled: loading,
      run: () => importInputRef.current?.click(),
    },
    ...(activeNote
      ? [
          {
            id: 'duplicate-note',
            label: 'Duplicate note',
            description: activeNote.title,
            group: 'Notes',
            icon: FileText,
            run: () => duplicateNote(activeNote),
          },
          {
            id: 'share-note',
            label: 'Share note in a conversation',
            description: activeNote.title,
            group: 'Notes',
            icon: MessageSquare,
            run: () => openSharePicker(activeNote),
          },
        ]
      : []),
  ]);
  return (
    <>
      {!loading && (
        <PageCommand
          actions={{}}
          onNote={(id) => {
            if (!notes.some((note) => note.id === id)) {
              notifications.error('Note unavailable', 'It may have been deleted.');
              return;
            }
            setSearch('');
            selectNote(id);
          }}
        />
      )}
      <div className="flex h-full overflow-hidden">
        {/* Note list panel */}
        <div
          className={cn(
            // Mobile: full width, toggled by mobileView
            'flex flex-col border-r',
            'w-full md:w-64 md:shrink-0',
            // On mobile hide when viewing editor
            mobileView === 'editor' ? 'hidden md:flex' : 'flex'
          )}
          style={{ borderColor: 'oklch(1 0 0 / 8%)' }}
        >
          {/* Header */}
          <div className="flex shrink-0 items-center gap-2 px-3 py-3">
            <StickyNote className="text-primary h-4 w-4 shrink-0" />
            <span className="flex-1 text-sm font-semibold">Notes</span>
            {/* Import file */}
            <input
              ref={importInputRef}
              type="file"
              accept=".md,.txt,.markdown"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  handleImportFile(file);
                  e.target.value = '';
                }
              }}
            />
            <button
              onClick={() => importInputRef.current?.click()}
              className="text-muted-foreground hover:text-foreground rounded-lg p-1 transition-colors hover:bg-white/6"
              title="Import note from file"
            >
              <Upload className="h-4 w-4" />
            </button>
            <button
              onClick={createNote}
              disabled={creating}
              className="text-muted-foreground hover:text-foreground rounded-lg p-1 transition-colors hover:bg-white/6"
              title="New note"
            >
              {creating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
            </button>
          </div>

          {/* Search */}
          <div className="shrink-0 px-2 pb-2">
            <div className="relative">
              <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 h-3 w-3 -translate-y-1/2" />
              <input
                ref={searchRef}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search notes or subjects"
                aria-label="Search notes or subjects"
                className="focus:border-primary/40 placeholder:text-muted-foreground/40 w-full rounded-lg border border-white/8 bg-white/5 py-1.5 pr-7 pl-7 text-xs outline-none"
              />
              {search && (
                <button
                  onClick={() => setSearch('')}
                  className="text-muted-foreground hover:text-foreground absolute top-1/2 right-2 -translate-y-1/2"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          {/* List */}
          <div className="flex-1 space-y-0.5 overflow-y-auto px-1.5 pb-2">
            {loading ? (
              Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="mx-1 mb-1 h-14 animate-pulse rounded-lg bg-white/5" />
              ))
            ) : filtered.length === 0 ? (
              <p className="text-muted-foreground py-8 text-center text-xs">
                {search ? 'No matches.' : 'No notes yet.'}
              </p>
            ) : (
              <AnimatePresence initial={false}>
                {filtered.map((note) => {
                  const Icon = STATUS_ICON[note.status];
                  const isActive = selected === note.id;
                  return (
                    <motion.div
                      key={note.id}
                      initial={{ opacity: 0, x: -8 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -8 }}
                      className={cn(
                        'group relative rounded-xl border transition-colors',
                        isActive
                          ? 'bg-primary/12 border-primary/20'
                          : 'hover:bg-muted/60 border-transparent'
                      )}
                    >
                      <button
                        className="focus-visible:ring-ring block w-full rounded-xl px-3 py-2.5 pr-9 text-left focus-visible:ring-2"
                        aria-pressed={isActive}
                        onClick={() => selectNote(note.id)}
                      >
                        <span className="mb-0.5 flex items-center gap-1.5">
                          <Icon
                            className="size-2.5 shrink-0"
                            style={{ color: STATUS_COLOR[note.status] }}
                          />
                          <span className="truncate text-xs font-medium">
                            {note.title || 'Untitled'}
                          </span>
                        </span>
                        <span className="text-muted-foreground block truncate pl-4 text-[11px] leading-snug">
                          {stripMd(note.content) || 'Empty'}
                        </span>
                        {names[String(note.subjectId)] && (
                          <span className="text-brand-strong mt-1 block truncate pl-4 text-[11px] font-medium">
                            {names[String(note.subjectId)]}
                          </span>
                        )}
                      </button>
                      <button
                        onClick={() => openSharePicker(note)}
                        aria-label={'Share ' + (note.title || 'Untitled') + ' to messages'}
                        className="text-muted-foreground hover:text-primary hover:bg-muted absolute top-1 right-1 grid size-8 place-items-center rounded-lg transition-opacity group-hover:opacity-100 focus-visible:opacity-100 pointer-fine:opacity-0"
                        title="Share to messages"
                      >
                        <MessageSquare className="size-3.5" />
                      </button>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            )}
          </div>

          {/* Bottom: note count */}
          <div
            className="text-muted-foreground shrink-0 border-t px-4 py-2 text-[10px]"
            style={{ borderColor: 'oklch(1 0 0 / 6%)' }}
          >
            {notes.length} note{notes.length !== 1 ? 's' : ''}
          </div>
        </div>

        {/* Editor pane  */}
        <div
          className={cn(
            'flex min-w-0 flex-1 flex-col',
            // On mobile hide when viewing list
            mobileView === 'list' ? 'hidden md:flex' : 'flex'
          )}
        >
          <AnimatePresence mode="wait">
            {activeNote ? (
              <motion.div
                key={activeNote.id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="h-full"
              >
                <NoteEditor
                  note={activeNote}
                  onUpdate={handleUpdate}
                  onDelete={() => handleDelete(activeNote.id)}
                  onDuplicate={() => duplicateNote(activeNote)}
                  onBack={() => setMobileView('list')}
                  onShareToMessages={() => openSharePicker(activeNote)}
                />
              </motion.div>
            ) : (
              <motion.div
                key="empty"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="text-muted-foreground flex flex-1 flex-col items-center justify-center gap-3"
              >
                <StickyNote className="h-10 w-10 opacity-20" />
                <p className="text-sm">Select a note or create a new one</p>
                <button
                  onClick={createNote}
                  disabled={creating}
                  className="text-primary hover:bg-primary/10 flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm transition-colors"
                >
                  {creating ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Plus className="h-4 w-4" />
                  )}
                  New note
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Share to messages picker */}
      <AnimatePresence>
        {shareCard && (
          <ShareConversationPicker card={shareCard} onClose={() => setShareCard(null)} />
        )}
      </AnimatePresence>
    </>
  );
}
