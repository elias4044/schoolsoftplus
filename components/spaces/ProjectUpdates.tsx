'use client';

import { useEffect } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';

import { useAuth } from '@/lib/auth-context';
import { getClientDb } from '@/lib/firebase';
import type { SpaceStore } from '@/lib/spaces/sync';
import { useFirebaseAuth } from '@/lib/useFirebaseAuth';

// The API remains the authority for membership, writes and conflict resolution.
export default function ProjectUpdates({ store }: { store: SpaceStore }) {
  const { session } = useAuth();
  const { fbUser, ready } = useFirebaseAuth();
  useEffect(() => {
    if (!ready || !fbUser || fbUser.uid !== session?.userId) return;
    let stop: (() => void) | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let attempts = 0;
    function retry() {
      store.setLive(false);
      clearTimeout(timer);
      timer = setTimeout(connect, Math.min(60000, 2000 * 2 ** attempts++));
    }
    function disconnect() {
      clearTimeout(timer);
      stop?.();
      stop = undefined;
      store.setLive(false);
    }
    function connect() {
      disconnect();
      if (document.hidden) return;
      try {
        stop = onSnapshot(
          doc(getClientDb(), 'spaces_boards_v1', store.id),
          { includeMetadataChanges: true },
          (snap) => {
            store.setLive(!snap.metadata.fromCache);
            if (snap.metadata.fromCache) return;
            attempts = 0;
            const data = snap.data();
            if (!data) {
              if (store.state.version) void store.refresh();
              return;
            }
            if (data.version <= store.state.version) return;
            try {
              store.incoming(JSON.parse(data.json), data.version);
            } catch {
              void store.refresh();
            }
          },
          () => {
            retry();
            void store.refresh();
          }
        );
      } catch {
        retry();
      }
    }
    connect();
    document.addEventListener('visibilitychange', connect);
    return () => {
      document.removeEventListener('visibilitychange', connect);
      disconnect();
    };
  }, [store, ready, fbUser, session?.userId]);
  return null;
}
