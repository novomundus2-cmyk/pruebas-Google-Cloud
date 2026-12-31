import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { classifyAuthPopupError } from '../utils/briefUtils';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/presentations',
  'https://www.googleapis.com/auth/presentations.readonly',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/spreadsheets.readonly',
];

export const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

const workspaceProvider = new GoogleAuthProvider();
for (const scope of WORKSPACE_SCOPES) {
  workspaceProvider.addScope(scope);
}
workspaceProvider.setCustomParameters({ prompt: 'select_account' });

const basicProvider = new GoogleAuthProvider();
basicProvider.setCustomParameters({ prompt: 'select_account' });

export type GoogleSignInResult =
  | { status: 'success'; user: User; accessToken: string | null }
  | { status: 'cancelled'; code: string }
  | { status: 'blocked'; code: string }
  | { status: 'error'; code: string; message: string };

export function classifyFirebaseAuthError(
  error: unknown,
): Exclude<GoogleSignInResult, { status: 'success' }> {
  return classifyAuthPopupError(error);
}

let isSigningIn = false;
let allowBasicSession = false;
// Cache OAuth access token strictly in memory (never localStorage or sessionStorage)
let cachedAccessToken: string | null = null;

export const initAuth = (
  onAuthSuccess?: (user: User, token: string | null) => void,
  onAuthFailure?: () => void,
) => {
  return onAuthStateChanged(auth, async (user: User | null) => {
    if (user) {
      if (cachedAccessToken || allowBasicSession) {
        if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        if (onAuthFailure) onAuthFailure();
      }
    } else {
      cachedAccessToken = null;
      allowBasicSession = false;
      if (onAuthFailure) onAuthFailure();
    }
  });
};

export const googleSignIn = async (): Promise<GoogleSignInResult> => {
  if (isSigningIn) {
    return { status: 'cancelled', code: 'auth/cancelled-popup-request' };
  }
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, workspaceProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      return {
        status: 'error',
        code: 'auth/missing-access-token',
        message: 'Google sign-in succeeded, but no Workspace access token was returned.',
      };
    }
    cachedAccessToken = credential.accessToken;
    allowBasicSession = true;
    return { status: 'success', user: result.user, accessToken: cachedAccessToken };
  } catch (error) {
    return classifyFirebaseAuthError(error);
  } finally {
    isSigningIn = false;
  }
};

export const googleBasicSignIn = async (): Promise<GoogleSignInResult> => {
  if (isSigningIn) {
    return { status: 'cancelled', code: 'auth/cancelled-popup-request' };
  }
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, basicProvider);
    allowBasicSession = true;
    return { status: 'success', user: result.user, accessToken: cachedAccessToken };
  } catch (error) {
    return classifyFirebaseAuthError(error);
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = (): string | null => cachedAccessToken;

export const clearAccessToken = (): void => {
  cachedAccessToken = null;
};

export const logout = async (): Promise<void> => {
  allowBasicSession = false;
  cachedAccessToken = null;
  await auth.signOut();
};
