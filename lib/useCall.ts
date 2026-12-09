'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  setDoc,
  Timestamp,
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

import { getClientDb } from './firebase';
import { useCallAudio, type CallAudioControls } from './useCallAudio';
import { useFirebaseAuth } from './useFirebaseAuth';

/*  ICE server config  */
function buildIceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
    { urls: 'stun:stun4.l.google.com:19302' },
  ];
  const turnUrl = process.env.NEXT_PUBLIC_TURN_URL;
  if (turnUrl) {
    servers.push({
      urls: turnUrl,
      username: process.env.NEXT_PUBLIC_TURN_USERNAME ?? '',
      credential: process.env.NEXT_PUBLIC_TURN_CREDENTIAL ?? '',
    });
  }
  return servers;
}

/*  Internal group peer state  */
interface PeerEntry {
  pc: RTCPeerConnection;
  connectionKey: string;
  isInitiator: boolean;
  candidateBuffer: RTCIceCandidateInit[];
  remoteDescSet: boolean;
  audioElement: HTMLAudioElement;
  unsubs: Unsubscribe[];
}

/*  Types  */
export type CallPhase =
  | 'idle'
  | 'requesting_mic'
  | 'calling'
  | 'connecting'
  | 'in_call'
  | 'ended'
  | 'declined'
  | 'failed';

export interface CallSession {
  callId: string;
  remoteUsername: string;
  isOutgoing: boolean;
}

export interface IncomingCall {
  callId: string;
  callerUserId: string;
}

export interface UseCallReturn {
  phase: CallPhase;
  session: CallSession | null;
  error: string | null;
  isMuted: boolean;
  startCall: (myUsername: string, calleeUserId: string) => Promise<void>;
  acceptCall: (callId: string, callerUserId: string, myUsername: string) => Promise<void>;
  declineCall: (callId: string) => Promise<void>;
  hangUp: () => Promise<void>;
  toggleMute: () => void;
  remoteAudioRef: React.RefObject<HTMLAudioElement | null>;
  audio: CallAudioControls;
  connectionState: RTCPeerConnectionState;
}

export type GroupCallPhase = 'idle' | 'joining' | 'in_call' | 'ended' | 'failed';

export interface GroupCallSession {
  callId: string;
  conversationId: string;
  participantIds: string[];
}

export interface UseGroupCallReturn {
  phase: GroupCallPhase;
  session: GroupCallSession | null;
  error: string | null;
  isMuted: boolean;
  mutedPeers: Set<string>;
  audio: CallAudioControls;
  peerStates: Record<string, RTCPeerConnectionState>;
  startGroupCall: (myUsername: string, conversationId: string) => Promise<void>;
  joinGroupCall: (callId: string, conversationId: string, myUsername: string) => Promise<void>;
  leaveGroupCall: () => Promise<void>;
  toggleMute: () => void;
  togglePeerMute: (username: string) => void;
}

/*  useCall  */
export function useCall(): UseCallReturn {
  const [phase, setPhase] = useState<CallPhase>('idle');
  const [session, setSession] = useState<CallSession | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const unsubsRef = useRef<Unsubscribe[]>([]);
  const callIdRef = useRef<string | null>(null);
  const ringTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Buffer for remote ICE candidates received before setRemoteDescription
  const iceCandidateBufferRef = useRef<RTCIceCandidateInit[]>([]);
  const remoteDescSetRef = useRef(false);
  const [connectionState, setConnectionState] = useState<RTCPeerConnectionState>('new');
  const getPeers = useCallback(() => (pcRef.current ? [pcRef.current] : []), []);
  const getAudioElements = useCallback(
    () => (remoteAudioRef.current ? [remoteAudioRef.current] : []),
    []
  );
  const audio = useCallAudio(localStreamRef, getPeers, getAudioElements);
  const { requestMicrophone, releaseMicrophone, playRemoteAudio } = audio;

  /*  cleanup  */
  const cleanup = useCallback(
    async (markEnded = false) => {
      if (ringTimeoutRef.current) {
        clearTimeout(ringTimeoutRef.current);
        ringTimeoutRef.current = null;
      }

      for (const unsub of unsubsRef.current) unsub();
      unsubsRef.current = [];

      iceCandidateBufferRef.current = [];
      remoteDescSetRef.current = false;

      const endedCallId = callIdRef.current;
      callIdRef.current = null;
      releaseMicrophone();

      if (pcRef.current) {
        pcRef.current.ontrack = null;
        pcRef.current.onicecandidate = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.close();
        pcRef.current = null;
      }

      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = null;
      }

      if (markEnded && endedCallId) {
        try {
          const callId = endedCallId;
          const batch = writeBatch(getClientDb());
          const [callerSnap, calleeSnap] = await Promise.all([
            getDocs(collection(getClientDb(), 'calls_v1', callId, 'callerCandidates')),
            getDocs(collection(getClientDb(), 'calls_v1', callId, 'calleeCandidates')),
          ]);
          callerSnap.docs.forEach((d) => batch.delete(d.ref));
          calleeSnap.docs.forEach((d) => batch.delete(d.ref));
          batch.delete(doc(getClientDb(), 'calls_v1', callId));
          await batch.commit();
        } catch {
          /* ignore — may already be deleted by the other party */
        }
      }
    },
    [releaseMicrophone]
  );

  /*  ICE candidate helpers  */
  // Add a remote candidate — buffer it if remote description isn't set yet
  const addRemoteCandidate = useCallback(
    async (pc: RTCPeerConnection, candidate: RTCIceCandidateInit) => {
      if (remoteDescSetRef.current && pc.signalingState !== 'closed') {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          /* ignore stale candidates */
        }
      } else {
        iceCandidateBufferRef.current.push(candidate);
      }
    },
    []
  );

  // Drain all buffered candidates after remote description is set
  const drainCandidateBuffer = useCallback(async (pc: RTCPeerConnection) => {
    remoteDescSetRef.current = true;
    const buffered = iceCandidateBufferRef.current.splice(0);
    for (const c of buffered) {
      if (pc.signalingState !== 'closed') {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(c));
        } catch {
          /* ignore */
        }
      }
    }
  }, []);

  /*  createPeerConnection  */
  const createPeerConnection = useCallback((): RTCPeerConnection => {
    const pc = new RTCPeerConnection({ iceServers: buildIceServers() });

    pc.ontrack = (event) => {
      const [stream] = event.streams;
      if (stream && remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = stream;
        void playRemoteAudio(remoteAudioRef.current);
      }
    };

    pc.onconnectionstatechange = () => {
      if (pcRef.current !== pc) return;
      if (pcRef.current !== pc) return;
      const state = pc.connectionState;
      setConnectionState(state);
      setConnectionState(state);
      if (state === 'connected') {
        setPhase('in_call');
      } else if (state === 'failed') {
        // Attempt ICE restart before giving up
        if (pc.signalingState !== 'closed') {
          pc.restartIce();
          setTimeout(() => {
            if (pc.connectionState === 'failed') {
              setPhase('failed');
              setError('Connection failed. Please try again.');
              cleanup(false);
            }
          }, 10_000);
        }
      } else if (state === 'disconnected') {
        setTimeout(() => {
          if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
            setPhase('ended');
            cleanup(false);
          }
        }, 8_000);
      }
    };

    return pc;
  }, [cleanup, playRemoteAudio]);

  /*  startCall (outgoing)  */
  const startCall = useCallback(
    async (myUsername: string, calleeUserId: string) => {
      if (phase !== 'idle') return;
      setError(null);
      iceCandidateBufferRef.current = [];
      remoteDescSetRef.current = false;

      try {
        setPhase('requesting_mic');

        const stream = await requestMicrophone();
        localStreamRef.current = stream;

        const pc = createPeerConnection();
        pcRef.current = pc;
        stream.getTracks().forEach((t) => pc.addTrack(t, stream));

        const callDocRef = doc(collection(getClientDb(), 'calls_v1'));
        callIdRef.current = callDocRef.id;

        const callerCandidatesRef = collection(
          getClientDb(),
          'calls_v1',
          callDocRef.id,
          'callerCandidates'
        );
        pc.onicecandidate = async (event) => {
          if (event.candidate) {
            await addDoc(callerCandidatesRef, event.candidate.toJSON()).catch(() => {});
          }
        };

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        await setDoc(callDocRef, {
          callerUserId: myUsername,
          calleeUserId,
          offer: { type: offer.type, sdp: offer.sdp },
          answer: null,
          status: 'ringing',
          createdAt: Date.now(),
          expireAt: Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000),
        });

        if (pcRef.current !== pc) {
          await deleteDoc(callDocRef).catch(() => {});
          return;
        }
        setSession({ callId: callDocRef.id, remoteUsername: calleeUserId, isOutgoing: true });
        setPhase('calling');

        const expectedCallId = callDocRef.id;
        ringTimeoutRef.current = setTimeout(async () => {
          if (callIdRef.current !== expectedCallId) return;
          setPhase('ended');
          await cleanup(true);
        }, 45_000);

        // Listen for answer, decline, and end
        const unsubCall = onSnapshot(callDocRef, async (snap) => {
          if (pcRef.current !== pc) return;
          if (!snap.exists()) {
            setPhase('ended');
            cleanup(false);
            return;
          }
          const data = snap.data();

          if (data.status === 'declined') {
            setPhase('declined');
            cleanup(false);
            return;
          }

          if (data.status === 'ended') {
            setPhase('ended');
            cleanup(false);
            return;
          }

          if (data.answer && pc.signalingState !== 'closed' && !pc.currentRemoteDescription) {
            try {
              await pc.setRemoteDescription(
                new RTCSessionDescription(data.answer as RTCSessionDescriptionInit)
              );
              await drainCandidateBuffer(pc);
              setPhase('connecting');
            } catch {
              /* ignore signaling errors */
            }
          }
        });
        unsubsRef.current.push(unsubCall);

        // Listen for callee's ICE candidates — buffer if answer not yet applied
        const calleeCandidatesRef = collection(
          getClientDb(),
          'calls_v1',
          callDocRef.id,
          'calleeCandidates'
        );
        const unsubCallee = onSnapshot(calleeCandidatesRef, (snap) => {
          snap.docChanges().forEach(async (change) => {
            if (change.type === 'added') {
              const currentPc = pcRef.current;
              if (currentPc) {
                await addRemoteCandidate(currentPc, change.doc.data() as RTCIceCandidateInit);
              }
            }
          });
        });
        unsubsRef.current.push(unsubCallee);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        const msg =
          err instanceof Error
            ? err.name === 'NotAllowedError'
              ? 'Microphone access denied. Allow access and try again.'
              : err.message
            : 'Could not start the call.';
        setError(msg);
        setPhase('failed');
        await cleanup(false);
      }
    },
    [
      phase,
      createPeerConnection,
      cleanup,
      addRemoteCandidate,
      drainCandidateBuffer,
      requestMicrophone,
    ]
  );

  /*  acceptCall (incoming)  */
  const acceptCall = useCallback(
    async (callId: string, callerUserId: string, myUsername: string) => {
      if (phase !== 'idle') return;
      setError(null);
      iceCandidateBufferRef.current = [];
      remoteDescSetRef.current = false;

      try {
        setPhase('requesting_mic');

        const stream = await requestMicrophone();
        localStreamRef.current = stream;

        const pc = createPeerConnection();
        pcRef.current = pc;
        stream.getTracks().forEach((t) => pc.addTrack(t, stream));

        callIdRef.current = callId;
        setSession({ callId, remoteUsername: callerUserId, isOutgoing: false });

        const callDocRef = doc(getClientDb(), 'calls_v1', callId);
        const callSnap = await getDoc(callDocRef);
        if (pcRef.current !== pc) return;
        if (!callSnap.exists()) throw new Error('Call session not found.');

        const callData = callSnap.data();
        if (callData.status !== 'ringing') throw new Error('Call is no longer available.');

        await pc.setRemoteDescription(
          new RTCSessionDescription(callData.offer as RTCSessionDescriptionInit)
        );
        // Remote desc set — callee side is safe to add ICE candidates immediately
        remoteDescSetRef.current = true;

        const answer = await pc.createAnswer();

        const calleeCandidatesRef = collection(getClientDb(), 'calls_v1', callId, 'calleeCandidates');
        pc.onicecandidate = async (event) => {
          if (event.candidate) {
            await addDoc(calleeCandidatesRef, event.candidate.toJSON()).catch(() => {});
          }
        };

        await pc.setLocalDescription(answer);

        await updateDoc(callDocRef, {
          answer: { type: answer.type, sdp: answer.sdp },
          status: 'active',
          expireAt: Timestamp.fromMillis(Date.now() + 2 * 60 * 60 * 1000),
        });

        if (pcRef.current !== pc) return;
        setPhase('connecting');

        // Caller's ICE candidates — remote desc is already set so add directly
        const callerCandidatesRef = collection(getClientDb(), 'calls_v1', callId, 'callerCandidates');
        const unsubCaller = onSnapshot(callerCandidatesRef, (snap) => {
          snap.docChanges().forEach(async (change) => {
            if (change.type === 'added') {
              const currentPc = pcRef.current;
              if (currentPc && currentPc.signalingState !== 'closed') {
                try {
                  await currentPc.addIceCandidate(
                    new RTCIceCandidate(change.doc.data() as RTCIceCandidateInit)
                  );
                } catch {
                  /* ignore */
                }
              }
            }
          });
        });
        unsubsRef.current.push(unsubCaller);

        const unsubCall = onSnapshot(callDocRef, (snap) => {
          if (!snap.exists()) {
            setPhase('ended');
            cleanup(false);
            return;
          }
          const data = snap.data();
          if (data.status === 'ended') {
            setPhase('ended');
            cleanup(false);
          }
        });
        unsubsRef.current.push(unsubCall);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        const msg =
          err instanceof Error
            ? err.name === 'NotAllowedError'
              ? 'Microphone access denied. Allow access and try again.'
              : err.message
            : 'Could not connect the call.';
        setError(msg);
        setPhase('failed');
        await cleanup(false);
      }
    },
    [phase, createPeerConnection, cleanup, requestMicrophone]
  );

  /*  declineCall  */
  const declineCall = useCallback(async (callId: string) => {
    try {
      // Signal "declined" first so the caller sees the explicit status,
      // then clean up the document after a brief delay.
      await updateDoc(doc(getClientDb(), 'calls_v1', callId), { status: 'declined' });
      setTimeout(async () => {
        try {
          await deleteDoc(doc(getClientDb(), 'calls_v1', callId));
        } catch {
          /* ignore */
        }
      }, 1_500);
    } catch {
      try {
        await deleteDoc(doc(getClientDb(), 'calls_v1', callId));
      } catch {
        /* ignore */
      }
    }
  }, []);

  /*  hangUp  */
  const hangUp = useCallback(async () => {
    const callId = callIdRef.current;
    setPhase('ended');
    const cleaning = cleanup(true);
    if (callId)
      await updateDoc(doc(getClientDb(), 'calls_v1', callId), { status: 'ended' }).catch(() => {});
    await cleaning;
  }, [cleanup]);

  /*  toggleMute  */
  const toggleMute = useCallback(() => {
    if (!localStreamRef.current) return;
    const next = !isMuted;
    localStreamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setIsMuted(next);
  }, [isMuted]);

  /*  cleanup on unmount  */
  useEffect(() => {
    return () => {
      const shouldMarkEnded = Boolean(callIdRef.current);
      cleanup(shouldMarkEnded);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /*  reset to idle after ended / failed / declined  */
  useEffect(() => {
    if (phase === 'ended' || phase === 'failed' || phase === 'declined') {
      const t = setTimeout(() => {
        setPhase('idle');
        setSession(null);
        setIsMuted(false);
      }, 2_500);
      return () => clearTimeout(t);
    }
  }, [phase]);

  return {
    phase,
    session,
    error,
    isMuted,
    startCall,
    acceptCall,
    declineCall,
    hangUp,
    toggleMute,
    remoteAudioRef,
    audio,
    connectionState,
  };
}

/* ══════════════════════════════════════════════════════════════
   useGroupCall — multi-party voice calls
══════════════════════════════════════════════════════════════ */
export function useGroupCall(): UseGroupCallReturn {
  const [phase, setPhase] = useState<GroupCallPhase>('idle');
  const [session, setSession] = useState<GroupCallSession | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState(false);
  const [mutedPeers, setMutedPeers] = useState<Set<string>>(new Set());

  const peersRef = useRef<Map<string, PeerEntry>>(new Map());
  const callIdRef = useRef<string | null>(null);
  const myUsernameRef = useRef<string>('');
  const localStreamRef = useRef<MediaStream | null>(null);
  const unsubsRef = useRef<Unsubscribe[]>([]);
  const [peerStates, setPeerStates] = useState<Record<string, RTCPeerConnectionState>>({});
  const getPeers = useCallback(() => [...peersRef.current.values()].map((entry) => entry.pc), []);
  const getAudioElements = useCallback(
    () => [...peersRef.current.values()].map((entry) => entry.audioElement),
    []
  );
  const audio = useCallAudio(localStreamRef, getPeers, getAudioElements);
  const { requestMicrophone, releaseMicrophone, playRemoteAudio } = audio;

  /*  cleanup a single peer  */
  const cleanupPeer = useCallback((username: string) => {
    const entry = peersRef.current.get(username);
    if (!entry) return;
    for (const unsub of entry.unsubs) unsub();
    entry.pc.ontrack = null;
    entry.pc.onicecandidate = null;
    entry.pc.onconnectionstatechange = null;
    entry.pc.close();
    entry.audioElement.pause();
    entry.audioElement.srcObject = null;
    peersRef.current.delete(username);
  }, []);

  /*  cleanup everything  */
  const cleanupAll = useCallback(
    async (removeFromFirestore = false) => {
      for (const unsub of unsubsRef.current) unsub();
      unsubsRef.current = [];

      for (const username of [...peersRef.current.keys()]) {
        cleanupPeer(username);
      }

      releaseMicrophone();
      setPeerStates({});

      const callId = callIdRef.current;
      const myUsername = myUsernameRef.current;
      callIdRef.current = null;
      myUsernameRef.current = '';
      if (removeFromFirestore && callId) {
        try {
          const callRef = doc(getClientDb(), 'group_calls_v2', callId);
          const callSnap = await getDoc(callRef);
          if (callSnap.exists()) {
            const remaining = (callSnap.data().participantIds as string[]).filter(
              (p) => p !== myUsername
            );
            if (remaining.length === 0) {
              await updateDoc(callRef, { status: 'ended', participantIds: [] });
            } else {
              await updateDoc(callRef, { participantIds: arrayRemove(myUsername) });
            }
          }

          // Delete connection documents for this user
          const connectionsRef = collection(getClientDb(), 'group_calls_v2', callId, 'connections');
          const [asInit, asResp] = await Promise.all([
            getDocs(query(connectionsRef, where('initiatorUserId', '==', myUsername))),
            getDocs(query(connectionsRef, where('responderUserId', '==', myUsername))),
          ]);
          const batch = writeBatch(getClientDb());
          for (const d of [...asInit.docs, ...asResp.docs]) {
            const key = d.id;
            const [fromI, fromR] = await Promise.all([
              getDocs(
                collection(getClientDb(), 'group_calls_v2', callId, 'connections', key, 'fromInitiator')
              ),
              getDocs(
                collection(getClientDb(), 'group_calls_v2', callId, 'connections', key, 'fromResponder')
              ),
            ]);
            fromI.docs.forEach((c) => batch.delete(c.ref));
            fromR.docs.forEach((c) => batch.delete(c.ref));
            batch.delete(d.ref);
          }
          await batch.commit();
        } catch {
          /* ignore */
        }
      }
    },
    [cleanupPeer, releaseMicrophone]
  );

  /*  create a PeerConnection for a group participant  */
  const createGroupPeer = useCallback(
    (
      peerUsername: string,
      callId: string,
      isInitiator: boolean,
      connectionKey: string
    ): PeerEntry => {
      const pc = new RTCPeerConnection({ iceServers: buildIceServers() });
      const audioElement = new Audio();
      audioElement.autoplay = true;

      const entry: PeerEntry = {
        pc,
        connectionKey,
        isInitiator,
        candidateBuffer: [],
        remoteDescSet: false,
        audioElement,
        unsubs: [],
      };

      pc.ontrack = (event) => {
        const [stream] = event.streams;
        if (stream) {
          audioElement.srcObject = stream;
          void playRemoteAudio(audioElement);
        }
      };

      pc.onconnectionstatechange = () => {
        if (peersRef.current.get(peerUsername)?.pc !== pc) return;
        setPeerStates((previous) => ({ ...previous, [peerUsername]: pc.connectionState }));
        if (pc.connectionState === 'failed') {
          pc.restartIce();
        } else if (pc.connectionState === 'disconnected') {
          setTimeout(() => {
            if (pc.connectionState === 'disconnected' || pc.connectionState === 'failed') {
              cleanupPeer(peerUsername);
              setSession((prev) => {
                if (!prev) return prev;
                return {
                  ...prev,
                  participantIds: prev.participantIds.filter((p) => p !== peerUsername),
                };
              });
            }
          }, 8_000);
        }
      };

      const iceColl = isInitiator
        ? collection(
            getClientDb(),
            'group_calls_v2',
            callId,
            'connections',
            connectionKey,
            'fromInitiator'
          )
        : collection(
            getClientDb(),
            'group_calls_v2',
            callId,
            'connections',
            connectionKey,
            'fromResponder'
          );

      pc.onicecandidate = async (event) => {
        if (event.candidate) {
          await addDoc(iceColl, event.candidate.toJSON()).catch(() => {});
        }
      };

      return entry;
    },
    [cleanupPeer, playRemoteAudio]
  );

  /*  add a remote ICE candidate (with buffering)  */
  const addGroupCandidate = useCallback(
    async (entry: PeerEntry, candidate: RTCIceCandidateInit) => {
      if (entry.remoteDescSet && entry.pc.signalingState !== 'closed') {
        try {
          await entry.pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          /* ignore */
        }
      } else {
        entry.candidateBuffer.push(candidate);
      }
    },
    []
  );

  /*  drain buffered ICE candidates  */
  const drainGroupBuffer = useCallback(async (entry: PeerEntry) => {
    entry.remoteDescSet = true;
    const buffered = entry.candidateBuffer.splice(0);
    for (const c of buffered) {
      if (entry.pc.signalingState !== 'closed') {
        try {
          await entry.pc.addIceCandidate(new RTCIceCandidate(c));
        } catch {
          /* ignore */
        }
      }
    }
  }, []);

  /*  connect to an existing peer (we are the joiner) */
  const connectToExistingPeer = useCallback(
    async (peerUsername: string, callId: string, myUsername: string) => {
      if (peersRef.current.has(peerUsername)) return;
      const localStream = localStreamRef.current;
      if (!localStream) return;

      const connectionKey = `${myUsername}---${peerUsername}`;
      const entry = createGroupPeer(peerUsername, callId, true, connectionKey);
      localStream.getTracks().forEach((t) => entry.pc.addTrack(t, localStream));
      peersRef.current.set(peerUsername, entry);

      const connectionRef = doc(getClientDb(), 'group_calls_v2', callId, 'connections', connectionKey);

      try {
        const offer = await entry.pc.createOffer();
        await entry.pc.setLocalDescription(offer);

        await setDoc(connectionRef, {
          initiatorUserId: myUsername,
          responderUserId: peerUsername,
          offer: { type: offer.type, sdp: offer.sdp },
          answer: null,
          createdAt: Date.now(),
        });

        const unsubConn = onSnapshot(connectionRef, async (snap) => {
          if (!snap.exists()) return;
          const data = snap.data();
          if (
            data.answer &&
            entry.pc.signalingState !== 'closed' &&
            !entry.pc.currentRemoteDescription
          ) {
            try {
              await entry.pc.setRemoteDescription(
                new RTCSessionDescription(data.answer as RTCSessionDescriptionInit)
              );
              await drainGroupBuffer(entry);
            } catch {
              /* ignore */
            }
          }
        });
        entry.unsubs.push(unsubConn);

        const fromResponderRef = collection(
          getClientDb(),
          'group_calls_v2',
          callId,
          'connections',
          connectionKey,
          'fromResponder'
        );
        const unsubIce = onSnapshot(fromResponderRef, (snap) => {
          snap.docChanges().forEach(async (change) => {
            if (change.type === 'added') {
              const e = peersRef.current.get(peerUsername);
              if (e) await addGroupCandidate(e, change.doc.data() as RTCIceCandidateInit);
            }
          });
        });
        entry.unsubs.push(unsubIce);
      } catch {
        cleanupPeer(peerUsername);
      }
    },
    [createGroupPeer, drainGroupBuffer, addGroupCandidate, cleanupPeer]
  );

  /*  respond to an incoming connection (we are responderUserId) */
  const handleIncomingConnection = useCallback(
    async (
      initiatorUsername: string,
      connectionKey: string,
      offerData: RTCSessionDescriptionInit,
      callId: string
    ) => {
      if (peersRef.current.has(initiatorUsername)) return;
      const localStream = localStreamRef.current;
      if (!localStream) return;

      const entry = createGroupPeer(initiatorUsername, callId, false, connectionKey);
      localStream.getTracks().forEach((t) => entry.pc.addTrack(t, localStream));
      peersRef.current.set(initiatorUsername, entry);

      const connectionRef = doc(getClientDb(), 'group_calls_v2', callId, 'connections', connectionKey);

      try {
        await entry.pc.setRemoteDescription(new RTCSessionDescription(offerData));
        await drainGroupBuffer(entry);

        const answer = await entry.pc.createAnswer();
        await entry.pc.setLocalDescription(answer);

        await updateDoc(connectionRef, {
          answer: { type: answer.type, sdp: answer.sdp },
        });

        const fromInitiatorRef = collection(
          getClientDb(),
          'group_calls_v2',
          callId,
          'connections',
          connectionKey,
          'fromInitiator'
        );
        const unsubIce = onSnapshot(fromInitiatorRef, (snap) => {
          snap.docChanges().forEach(async (change) => {
            if (change.type === 'added') {
              const e = peersRef.current.get(initiatorUsername);
              if (e) await addGroupCandidate(e, change.doc.data() as RTCIceCandidateInit);
            }
          });
        });
        entry.unsubs.push(unsubIce);

        setSession((prev) => {
          if (!prev || prev.participantIds.includes(initiatorUsername)) return prev;
          return { ...prev, participantIds: [...prev.participantIds, initiatorUsername] };
        });
      } catch {
        cleanupPeer(initiatorUsername);
      }
    },
    [createGroupPeer, drainGroupBuffer, addGroupCandidate, cleanupPeer]
  );

  /*  subscribe to Firestore group call events  */
  const subscribeToGroupCall = useCallback(
    (callId: string, myUsername: string) => {
      const callRef = doc(getClientDb(), 'group_calls_v2', callId);

      const unsubCall = onSnapshot(callRef, (snap) => {
        if (!snap.exists() || snap.data().status === 'ended') {
          setPhase('ended');
          cleanupAll(false);
          return;
        }
        const participantIds = snap.data().participantIds as string[];
        setSession((prev) => (prev ? { ...prev, participantIds } : prev));
      });
      unsubsRef.current.push(unsubCall);

      const connectionsRef = collection(getClientDb(), 'group_calls_v2', callId, 'connections');
      const incomingQuery = query(connectionsRef, where('responderUserId', '==', myUsername));
      const unsubConns = onSnapshot(incomingQuery, (snap) => {
        snap.docChanges().forEach(async (change) => {
          if (change.type === 'added') {
            const data = change.doc.data();
            if (data.offer && !peersRef.current.has(data.initiatorUserId)) {
              await handleIncomingConnection(
                data.initiatorUserId,
                change.doc.id,
                data.offer as RTCSessionDescriptionInit,
                callId
              );
            }
          }
        });
      });
      unsubsRef.current.push(unsubConns);
    },
    [cleanupAll, handleIncomingConnection]
  );

  /*  startGroupCall  */
  const startGroupCall = useCallback(
    async (myUsername: string, conversationId: string) => {
      if (phase !== 'idle') return;
      setError(null);

      try {
        setPhase('joining');
        myUsernameRef.current = myUsername;

        const stream = await requestMicrophone();
        localStreamRef.current = stream;

        const callDocRef = doc(collection(getClientDb(), 'group_calls_v2'));
        callIdRef.current = callDocRef.id;

        await setDoc(callDocRef, {
          conversationId,
          startedByUserId: myUsername,
          status: 'active',
          participantIds: [myUsername],
          createdAt: Date.now(),
          expireAt: Timestamp.fromMillis(Date.now() + 4 * 60 * 60 * 1000),
        });

        if (callIdRef.current !== callDocRef.id || localStreamRef.current !== stream) {
          await deleteDoc(callDocRef).catch(() => {});
          return;
        }
        setSession({ callId: callDocRef.id, conversationId, participantIds: [myUsername] });
        setPhase('in_call');

        subscribeToGroupCall(callDocRef.id, myUsername);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        const msg =
          err instanceof Error
            ? err.name === 'NotAllowedError'
              ? 'Microphone access denied. Allow access and try again.'
              : err.message
            : 'Could not start the call.';
        setError(msg);
        setPhase('failed');
        await cleanupAll(false);
      }
    },
    [phase, cleanupAll, subscribeToGroupCall, requestMicrophone]
  );

  /*  joinGroupCall  */
  const joinGroupCall = useCallback(
    async (callId: string, conversationId: string, myUsername: string) => {
      if (phase !== 'idle') return;
      setError(null);

      try {
        setPhase('joining');
        myUsernameRef.current = myUsername;

        const stream = await requestMicrophone();
        localStreamRef.current = stream;
        callIdRef.current = callId;

        const callRef = doc(getClientDb(), 'group_calls_v2', callId);
        const existingParticipants = await runTransaction(getClientDb(), async (tx) => {
          const snap = await tx.get(callRef);
          if (!snap.exists()) throw new Error('Call not found.');
          const data = snap.data();
          if (data.status !== 'active') throw new Error('Call has ended.');
          const current = data.participantIds as string[];
          if (current.includes(myUsername)) return current.filter((p) => p !== myUsername);
          tx.update(callRef, { participantIds: arrayUnion(myUsername) });
          return current;
        });

        if (callIdRef.current !== callId || localStreamRef.current !== stream) {
          await updateDoc(callRef, { participantIds: arrayRemove(myUsername) }).catch(() => {});
          return;
        }
        setSession({
          callId,
          conversationId,
          participantIds: [...existingParticipants, myUsername],
        });
        setPhase('in_call');

        for (const peer of existingParticipants) {
          await connectToExistingPeer(peer, callId, myUsername);
        }

        subscribeToGroupCall(callId, myUsername);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        const msg =
          err instanceof Error
            ? err.name === 'NotAllowedError'
              ? 'Microphone access denied. Allow access and try again.'
              : err.message
            : 'Could not join the call.';
        setError(msg);
        setPhase('failed');
        await cleanupAll(false);
      }
    },
    [phase, cleanupAll, connectToExistingPeer, subscribeToGroupCall, requestMicrophone]
  );

  /*  leaveGroupCall  */
  const leaveGroupCall = useCallback(async () => {
    setPhase('ended');
    await cleanupAll(true);
    setTimeout(() => {
      setPhase('idle');
      setSession(null);
      setIsMuted(false);
      setMutedPeers(new Set());
    }, 2_000);
  }, [cleanupAll]);

  /*  toggleMute (local mic)  */
  const toggleMute = useCallback(() => {
    if (!localStreamRef.current) return;
    const next = !isMuted;
    localStreamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setIsMuted(next);
  }, [isMuted]);

  /*  togglePeerMute (mute a remote participant locally) */
  const togglePeerMute = useCallback((username: string) => {
    const entry = peersRef.current.get(username);
    if (entry) {
      entry.audioElement.muted = !entry.audioElement.muted;
    }
    setMutedPeers((prev) => {
      const next = new Set(prev);
      if (next.has(username)) {
        next.delete(username);
      } else {
        next.add(username);
      }
      return next;
    });
  }, []);

  /*  cleanup on unmount  */
  useEffect(() => {
    return () => {
      void cleanupAll(Boolean(callIdRef.current));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /*  reset to idle after ended / failed  */
  useEffect(() => {
    if (phase === 'ended' || phase === 'failed') {
      const t = setTimeout(() => {
        setPhase('idle');
        setSession(null);
        setIsMuted(false);
        setMutedPeers(new Set());
      }, 2_500);
      return () => clearTimeout(t);
    }
  }, [phase]);

  return {
    phase,
    session,
    error,
    isMuted,
    mutedPeers,
    audio,
    peerStates,
    startGroupCall,
    joinGroupCall,
    leaveGroupCall,
    toggleMute,
    togglePeerMute,
  };
}

/* ══════════════════════════════════════════════════════════════
   useIncomingCall — detect ringing DM calls for a user
══════════════════════════════════════════════════════════════ */
export function useIncomingCall(username: string): IncomingCall | null {
  const [incomingCall, setIncomingCall] = useState<IncomingCall | null>(null);
  const { fbUser, ready } = useFirebaseAuth();

  useEffect(() => {
    if (!ready || !fbUser || !username) return;

    const q = query(
      collection(getClientDb(), 'calls_v1'),
      where('calleeUserId', '==', username),
      where('status', '==', 'ringing')
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        if (snap.empty) {
          setIncomingCall(null);
          return;
        }
        const sorted = snap.docs
          .map(
            (d) =>
              ({ id: d.id, ...d.data() }) as {
                id: string;
                callerUserId: string;
                createdAt: number;
              }
          )
          .sort((a, b) => b.createdAt - a.createdAt);
        const first = sorted[0];
        setIncomingCall({ callId: first.id, callerUserId: first.callerUserId });
      },
      (err) => {
        // Silently handle permission-denied (rules not yet deployed) or auth errors.
        if (err.code !== 'permission-denied') {
          console.warn('[useIncomingCall] snapshot error:', err);
        }
        setIncomingCall(null);
      }
    );

    return unsub;
  }, [ready, fbUser, username]);

  return incomingCall;
}

/* ══════════════════════════════════════════════════════════════
   useActiveGroupCallForConversation
   Returns the live group call in a conversation, or null.
══════════════════════════════════════════════════════════════ */
export function useActiveGroupCallForConversation(
  conversationId: string | null
): { callId: string; participantIds: string[]; startedByUserId: string } | null {
  const [data, setData] = useState<{
    callId: string;
    participantIds: string[];
    startedByUserId: string;
  } | null>(null);
  const { fbUser, ready } = useFirebaseAuth();

  useEffect(() => {
    if (!ready || !fbUser || !conversationId) {
      setData(null);
      return;
    }

    const q = query(
      collection(getClientDb(), 'group_calls_v2'),
      where('conversationId', '==', conversationId),
      where('status', '==', 'active')
    );

    const unsub = onSnapshot(
      q,
      (snap) => {
        if (snap.empty) {
          setData(null);
          return;
        }
        const d = snap.docs[0];
        const callData = d.data();
        setData({
          callId: d.id,
          participantIds: callData.participantIds as string[],
          startedByUserId: callData.startedByUserId as string,
        });
      },
      () => setData(null)
    );

    return unsub;
  }, [ready, fbUser, conversationId]);

  return data;
}
