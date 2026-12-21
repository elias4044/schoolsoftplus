import { useEffect, useState, type ReactNode } from 'react';

import { apiFetch } from '@/lib/api-client';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

export function request<T>(url: string, data: unknown, method = 'POST') {
  return apiFetch<T>(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

export function useResource<T>(url: string, enabled = true) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    apiFetch<T>(url, { signal: controller.signal })
      .then((value) => {
        if (!controller.signal.aborted) setData(value);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [url, version, enabled]);
  function refresh() {
    setError('');
    setLoading(true);
    setVersion((v) => v + 1);
  }
  return { data, setData, error, loading, refresh };
}

export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  }
  return { busy, run, error };
}

export function Modal({
  title,
  children,
  close,
  busy = false,
  wide = false,
  dismissOutside = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  busy?: boolean;
  wide?: boolean;
  dismissOutside?: boolean;
}) {
  const [trigger] = useState(() => document.activeElement);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        onCloseAutoFocus={(e) => {
          if (trigger instanceof HTMLElement && trigger.isConnected) {
            e.preventDefault();
            trigger.focus();
          }
        }}
        onPointerDownOutside={(e) => {
          if (!dismissOutside || busy) e.preventDefault();
        }}
        className={'grid-cols-1 ' + (wide ? 'max-w-2xl' : '')}
      >
        <DialogTitle className="pr-10 leading-tight wrap-anywhere">{title}</DialogTitle>
        {children}
      </DialogContent>
    </Dialog>
  );
}
export function Choice({
  label,
  value,
  options,
  change,
}: {
  label: string;
  value: string;
  options: Record<string, string>;
  change: (v: string) => void;
}) {
  return (
    <Select value={value} onValueChange={change}>
      <SelectTrigger aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {Object.entries(options).map(([id, name]) => (
          <SelectItem key={id} value={id}>
            {name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
export const area =
  'bg-background border-input focus-visible:ring-ring mt-1 w-full resize-y rounded-xl border p-3 text-sm focus-visible:ring-2 outline-none';
export function ErrorText({ message }: { message: string }) {
  return message ? (
    <p role="alert" className="text-destructive text-sm wrap-anywhere">
      {message}
    </p>
  ) : null;
}
