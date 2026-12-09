import { getApp, getApps, initializeApp } from 'firebase/app';
import { initializeAuth, inMemoryPersistence } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim(),
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim(),
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  measurementId: process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID,
};

function getClientApp() {
  // Client modules can be evaluated during server rendering and prerendering.
  if (typeof window === 'undefined' || !firebaseConfig.apiKey || !firebaseConfig.projectId) {
    return null;
  }
  return getApps().length ? getApp() : initializeApp(firebaseConfig);
}

export function getClientAuth() {
  const app = getClientApp();
  return app ? initializeAuth(app, { persistence: inMemoryPersistence }) : null;
}

export function getClientDb() {
  const app = getClientApp();
  if (!app) throw new Error('Realtime Firebase services are unavailable.');
  return getFirestore(app);
}
