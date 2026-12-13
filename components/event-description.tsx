'use client';

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import {
  Bold,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  RemoveFormatting,
  Strikethrough,
  Underline,
  Unlink,
} from 'lucide-react';

import { validEventLink } from '@/lib/event-details';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

import { Reveal } from './schedule-controls';

const formats = [
  ['Bold', 'bold', Bold],
  ['Italic', 'italic', Italic],
  ['Underline', 'underline', Underline],
  ['Strikethrough', 'strikeThrough', Strikethrough],
  ['Link', 'createLink', Link2],
  ['Remove link', 'unlink', Unlink],
  ['Bullet list', 'insertUnorderedList', List],
  ['Numbered list', 'insertOrderedList', ListOrdered],
  ['Divider', 'insertHorizontalRule', Minus],
  ['Clear formatting', 'removeFormat', RemoveFormatting],
] as const;

export function EventDescription({ editor }: { editor: RefObject<HTMLDivElement | null> }) {
  const selection = useRef<Range | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [active, setActive] = useState<string[]>([]);
  const remember = useCallback(() => {
    const current = window.getSelection();
    if (
      current?.rangeCount &&
      editor.current?.contains(current.getRangeAt(0).commonAncestorContainer)
    ) {
      selection.current = current.getRangeAt(0).cloneRange();
      const node = current.anchorNode;
      const element = node instanceof Element ? node : node?.parentElement;
      const next = [
        'bold',
        'italic',
        'underline',
        'strikeThrough',
        'insertUnorderedList',
        'insertOrderedList',
      ].filter((cmd) => document.queryCommandState(cmd));
      if (element?.closest('a')) next.push('createLink');
      setActive((prev) => (prev.join() === next.join() ? prev : next));
    }
  }, [editor]);
  useEffect(() => {
    document.addEventListener('selectionchange', remember);
    return () => document.removeEventListener('selectionchange', remember);
  }, [remember]);
  function run(command: string, value?: string) {
    const root = editor.current;
    if (!root) return;
    const range = selection.current;
    const restore = !root.contains(window.getSelection()?.anchorNode ?? null);
    root.focus();
    const current = window.getSelection();
    if (range && root.contains(range.commonAncestorContainer) && current && restore) {
      current.removeAllRanges();
      current.addRange(range);
    }
    if (command === 'createLink' && current?.isCollapsed && value) {
      const anchor = document.createElement('a');
      anchor.href = value;
      anchor.textContent = value;
      document.execCommand('insertHTML', false, anchor.outerHTML);
    } else document.execCommand(command, false, value);
    remember();
  }
  const valid = url !== null && validEventLink(url.trim()) && !url.startsWith('/');
  function addLink() {
    if (url && valid) {
      run('createLink', url.trim());
      setUrl(null);
    }
  }
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium">Description</p>
      <div className="border-input focus-within:ring-ring/40 rounded-xl border focus-within:ring-2">
        <div
          role="group"
          aria-label="Format description"
          className="border-border flex flex-wrap gap-0.5 border-b p-1"
        >
          {formats.map(([label, command, Icon]) => (
            <button
              type="button"
              key={command}
              aria-pressed={
                ['removeFormat', 'unlink', 'insertHorizontalRule'].includes(command)
                  ? undefined
                  : active.includes(command) || (command === 'createLink' && url !== null)
              }
              title={label}
              aria-label={label}
              className="aria-pressed:bg-brand-soft aria-pressed:text-brand-strong aria-pressed:ring-brand/50 active:bg-brand-soft text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring rounded-md p-2 transition-[background-color,color,scale] duration-150 focus-visible:ring-2 active:scale-90 aria-pressed:ring-1 aria-pressed:ring-inset motion-reduce:transition-none motion-reduce:active:scale-100"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                if (command === 'createLink') setUrl(url === null ? '' : null);
                else run(command);
              }}
            >
              <Icon className="size-4" />
            </button>
          ))}
        </div>
        <Reveal show={url !== null}>
          <div className="flex items-center gap-1 p-1">
            <Input
              autoFocus
              aria-label="Link address"
              placeholder="https://"
              value={url ?? ''}
              onChange={(e) => setUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addLink();
                }
              }}
            />
            <Button type="button" size="sm" disabled={!valid} onClick={addLink}>
              Insert
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setUrl(null)}>
              Cancel
            </Button>
          </div>
        </Reveal>
        <div
          ref={editor}
          role="textbox"
          aria-label="Event description"
          aria-multiline
          contentEditable
          onBlur={remember}
          onSelect={remember}
          onInput={remember}
          onPaste={(e) => {
            e.preventDefault();
            document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
          }}
          onDrop={(e) => e.preventDefault()}
          className="max-h-56 min-h-24 overflow-y-auto p-3 text-sm wrap-break-word outline-none [&_a]:underline [&_hr]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5"
        />
      </div>
    </div>
  );
}
