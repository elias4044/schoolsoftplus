'use client';

import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';

import { localAccountKey } from '@/lib/browser-accounts';

export type CaptureDetail = { text?: string; kind?: string; subject?: string; topic?: string };
const Form = dynamic(() => import('./CaptureForm'), { ssr: false });
export default function Capture() {
  const [active, set] = useState<CaptureDetail>();
  const initial = useRef(false);
  useEffect(() => {
    function handle(e: Event) {
      set((e as CustomEvent<CaptureDetail>).detail ?? {});
    }
    function key(e: KeyboardEvent) {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
      let shortcut = 'j';
      try {
        shortcut = JSON.parse(localStorage.getItem(localAccountKey('spaces:captureKey')) || '"j"');
      } catch {}
      if (e.key.toLowerCase() === shortcut) {
        e.preventDefault();
        set({});
      }
    }
    window.addEventListener('spaces-capture', handle);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('spaces-capture', handle);
      window.removeEventListener('keydown', key);
    };
  }, []);
  useEffect(() => {
    if (initial.current) return;
    initial.current = true;
    try {
      if (
        location.pathname === '/dashboard' &&
        localStorage.getItem(localAccountKey('spaces:landing')) === 'true'
      )
        location.replace('/spaces');
    } catch {}
  }, []);
  return active ? <Form detail={active} close={() => set(undefined)} /> : null;
}
