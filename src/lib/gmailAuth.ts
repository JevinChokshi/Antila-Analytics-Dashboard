import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const GMAIL_SCOPES = ['https://www.googleapis.com/auth/gmail.send'];

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
GMAIL_SCOPES.forEach((s) => provider.addScope(s));
provider.setCustomParameters({ prompt: 'select_account' });

let isSigningIn = false;
// In-memory token cache only (never persisted to localStorage or sessionStorage)
let cachedAccessToken: string | null = null;
let cachedUser: User | null = null;

export function initGmailAuth(
  onUpdate: (user: User | null, token: string | null) => void,
) {
  return onAuthStateChanged(auth, (user) => {
    if (user) {
      cachedUser = user;
      if (cachedAccessToken) {
        onUpdate(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onUpdate(null, null);
      }
    } else {
      cachedAccessToken = null;
      cachedUser = null;
      onUpdate(null, null);
    }
  });
}

export async function signInForGmail(): Promise<{ user: User; accessToken: string }> {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain sending permission from Google. Please try again.');
    }
    cachedAccessToken = credential.accessToken;
    cachedUser = result.user;
    return { user: result.user, accessToken: credential.accessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getGmailSession(): { user: User | null; accessToken: string | null } {
  return { user: cachedUser, accessToken: cachedAccessToken };
}

export function clearCachedGmailToken() {
  cachedAccessToken = null;
}

export async function signOutGmail(): Promise<void> {
  cachedAccessToken = null;
  cachedUser = null;
  await auth.signOut();
}
