'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  limit,
  limitToLast,
  onSnapshot,
  orderBy,
  query,
  Unsubscribe,
  where,
} from 'firebase/firestore';

import { normalizeMessageIdentity, type AccountAliases } from './accountReferences';
import { getClientDb } from './firebase';
import { useFirebaseAuth } from './useFirebaseAuth';

/* ── Types (mirrored from messagingDb.ts) ──────────────── */
export interface ReplyTo {
  messageId: string;
  content: string;
  senderDisplayName: string;
}

export interface NoteShareCard {
  type: 'note';
  noteId: string;
  title: string;
  preview: string;
  fullContent?: string; // full raw markdown stored at share time
  status: 'draft' | 'published' | 'archived';
  sharedAt: number;
}

export interface GradeShareCard {
  type: 'grade';
  assignmentId: number;
  assignmentTitle: string;
  subjectName: string;
  assignmentType: string;
  grade: string;
  confidence: 'confirmed' | 'estimated';
  totalPoints: string | null;
  sharedAt: number;
}

export interface FlashDeckShareCard {
  type: 'flashdeck';
  deckId: string;
  title: string;
  description: string;
  color: string;
  icon: string;
  cardCount: number;
  tags: string[];
  subjectName: string | null;
  sharedByUserId: string;
  sharedAt: number;
}

export type ShareCard = NoteShareCard | GradeShareCard | FlashDeckShareCard;

export interface RTMessage {
  id: string;
  conversationId: string;
  senderUserId: string;
  senderDisplayName: string;
  content: string;
  edited: boolean;
  editedAt: number | null;
  pinned: boolean;
  deletedAt: number | null;
  createdAt: number;
  reactions: Record<string, string[]>;
  replyTo: ReplyTo | null;
  shareCard: ShareCard | null;
  isNew?: boolean;
  sending?: boolean;
}

export interface RTConversation {
  id: string;
  type: 'dm' | 'group';
  participantIds: string[];
  participantNames: Record<string, string>;
  participantPfpUrls: Record<string, string>;
  groupName: string | null;
  groupDescription: string | null;
  adminUserId: string | null;
  encrypted: boolean;
  lastMessage: string;
  lastSenderUserId: string;
  lastAt: number;
  lastReadAt: Record<string, number>;
  createdAt: number;
  participantAliases?: AccountAliases;
}

/* ── useConversations ─────────────────────────────────── */
export function useConversations(username: string) {
  const { fbUser, ready } = useFirebaseAuth();
  const [conversations, setConversations] = useState<RTConversation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryVersion, setRetryVersion] = useState(0);
  const unsubRef = useRef<Unsubscribe | null>(null);

  useEffect(() => {
    if (!ready || !fbUser || !username) return;

    setLoading(true);
    setError(null);
    const q = query(
      collection(getClientDb(), 'conversations_v1'),
      where('participantIds', 'array-contains', username),
      orderBy('lastAt', 'desc'),
      limit(50)
    );

    unsubRef.current = onSnapshot(
      q,
      (snap) => {
        const convos: RTConversation[] = snap.docs.map((doc) => {
          const d = doc.data();
          return {
            id: doc.id,
            type: (d.type === 'group' ? 'group' : 'dm') as 'dm' | 'group',
            participantIds: d.participantIds ?? [],
            participantAliases: d.participantAliases ?? {},
            participantNames: d.participantNames ?? {},
            participantPfpUrls: d.participantPfpUrls ?? {},
            groupName: d.groupName ?? null,
            groupDescription: d.groupDescription ?? null,
            adminUserId: d.adminUserId ?? null,
            encrypted: d.encrypted ?? false,
            lastMessage: d.lastMessage ?? '',
            lastSenderUserId: d.lastSenderUserId ?? '',
            lastAt: d.lastAt ?? 0,
            lastReadAt: d.lastReadAt ?? {},
            createdAt: d.createdAt ?? 0,
          };
        });
        setConversations(convos);
        setLoading(false);
      },
      (err) => {
        console.error('[useConversations] snapshot error:', err);
        setError('Conversations could not load. Check your connection and try again.');
        setLoading(false);
      }
    );

    return () => {
      unsubRef.current?.();
    };
  }, [ready, fbUser, username, retryVersion]);

  return { conversations, loading, error, retry: () => setRetryVersion((version) => version + 1) };
}

/* ── useMessages ──────────────────────────────────────── */
export function useMessages(conversationId: string | null, aliases?: AccountAliases) {
  const { fbUser, ready } = useFirebaseAuth();
  const [messages, setMessages] = useState<RTMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryVersion, setRetryVersion] = useState(0);
  const unsubRef = useRef<Unsubscribe | null>(null);
  const knownIdsRef = useRef<Set<string>>(new Set());
  const initialLoadDoneRef = useRef(false);

  const applyUpdate = useCallback((msgs: RTMessage[]) => {
    if (!initialLoadDoneRef.current) {
      // First snapshot — mark all as NOT new (they're historical)
      initialLoadDoneRef.current = true;
      knownIdsRef.current = new Set(msgs.map((m) => m.id));
      setMessages(msgs.map((m) => ({ ...m, isNew: false })));
    } else {
      // Subsequent snapshots — flag genuinely new IDs
      const result = msgs.map((m) => {
        if (!knownIdsRef.current.has(m.id)) {
          knownIdsRef.current.add(m.id);
          return { ...m, isNew: true };
        }
        return { ...m, isNew: false };
      });
      setMessages(result);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    unsubRef.current?.();
    unsubRef.current = null;
    setMessages([]);
    setError(null);
    knownIdsRef.current = new Set();
    initialLoadDoneRef.current = false;

    if (!ready || !fbUser || !conversationId) return;

    setLoading(true);
    const q = query(
      collection(getClientDb(), 'messages_v1'),
      where('conversationId', '==', conversationId),
      orderBy('createdAt', 'asc'),
      limitToLast(100)
    );

    unsubRef.current = onSnapshot(
      q,
      (snap) => {
        const msgs: RTMessage[] = snap.docs.map((doc) => {
          const d = doc.data();
          return {
            id: doc.id,
            conversationId: d.conversationId ?? '',
            senderUserId: d.senderUserId ?? d.senderUsername ?? '',
            senderDisplayName: d.senderDisplayName ?? '',
            content: d.content ?? '',
            edited: d.edited ?? false,
            editedAt: d.editedAt ?? null,
            pinned: d.pinned ?? false,
            deletedAt: d.deletedAt ?? null,
            createdAt: d.createdAt ?? 0,
            reactions: d.reactions ?? {},
            replyTo: d.replyTo ?? null,
            shareCard: d.shareCard ?? null,
          };
        });
        applyUpdate(msgs);
      },
      (err) => {
        console.error('[useMessages] snapshot error:', err);
        setError('Messages could not load. Check your connection and try again.');
        setLoading(false);
      }
    );

    return () => {
      unsubRef.current?.();
    };
  }, [ready, fbUser, conversationId, applyUpdate, retryVersion]);

  const normalizedMessages = useMemo(
    () => messages.map((message) => normalizeMessageIdentity(message, aliases ?? {}) as RTMessage),
    [messages, aliases]
  );
  return {
    messages: normalizedMessages,
    loading,
    error,
    retry: () => setRetryVersion((version) => version + 1),
  };
}
