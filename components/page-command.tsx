'use client';

import { Suspense, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';

type Props = {
  actions: Record<string, () => void>;
  onNote?: (id: string) => void;
};

function Intent({ actions, onNote }: Props) {
  const params = useSearchParams();
  useEffect(() => {
    const url = new URL(window.location.href);
    // Consume only the live navigation, including during Strict Mode effect replay.
    if (url.searchParams.toString() !== params.toString()) return;
    const note = params.get('note');
    const action = params.get('action') ?? (params.get('print') === 'true' ? 'print' : '');
    if (note && onNote) {
      url.searchParams.delete('note');
      window.history.replaceState(null, '', url);
      onNote(note);
    } else if (Object.hasOwn(actions, action)) {
      url.searchParams.delete('action');
      if (action === 'print') url.searchParams.delete('print');
      window.history.replaceState(null, '', url);
      actions[action]();
    }
  }, [params, actions, onNote]);
  return null;
}

export function PageCommand(props: Props) {
  return (
    <Suspense fallback={null}>
      <Intent {...props} />
    </Suspense>
  );
}
