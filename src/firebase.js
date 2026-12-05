import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
} from 'firebase/auth';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
  firebaseConfig.projectId &&
  firebaseConfig.apiKey !== 'your_api_key_here'
);

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export async function signInWithGoogle() {
  if (!isFirebaseConfigured) {
    return {
      user: null,
      error: 'Firebase environment variables are not configured.',
    };
  }
  try {
    const result = await signInWithPopup(auth, googleProvider);
    return { user: result.user, error: null };
  } catch (err) {
    console.error('Google Sign-In error:', err);
    if (err?.code === 'auth/operation-not-allowed') {
      return {
        user: null,
        error:
          'Enable Google Sign-In in Firebase Console → Authentication → Sign-in method → Google.',
      };
    }
    if (err?.code === 'auth/unauthorized-domain') {
      return {
        user: null,
        error:
          'Add this domain in Firebase Console → Authentication → Settings → Authorized domains.',
      };
    }
    if (err?.code === 'auth/popup-closed-by-user') {
      return { user: null, error: null };
    }
    return { user: null, error: err?.message || 'Could not sign in with Google.' };
  }
}

export async function logOutUser() {
  try {
    await signOut(auth);
  } catch (err) {
    console.error('Sign-out error:', err);
  }
}

export function subscribeToGoogleUser(callback) {
  return onAuthStateChanged(auth, (firebaseUser) => {
    // Ignore legacy anonymous sessions so users authenticate cleanly with Google
    if (firebaseUser && !firebaseUser.isAnonymous) {
      callback(firebaseUser);
    } else {
      callback(null);
    }
  });
}
