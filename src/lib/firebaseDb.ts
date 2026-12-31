import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  BriefLanguage,
  NoteCategoryTag,
  ResearchBrief,
  StrategicNoteItem,
} from '../types/brief';
import {
  sanitizeBriefPayloadForFirestore,
  sanitizeDocId,
  validateAndSanitizeNoteDraft,
} from '../utils/briefUtils';
import { app, auth } from './workspaceAuth';

/* CRITICAL: Always pass firestoreDatabaseId from firebase-applet-config.json */
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

export const FIREBASE_PROJECT_INFO = {
  projectId: firebaseConfig.projectId,
  firestoreDatabaseId: firebaseConfig.firestoreDatabaseId,
  authDomain: firebaseConfig.authDomain,
  region: 'europe-west3',
};

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: Array<{
      providerId?: string | null;
      email?: string | null;
    }>;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

function timestampToIso(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && val.length >= 10) {
    return val;
  }
  return new Date().toISOString();
}

export function canSyncWithFirestore(): boolean {
  return Boolean(auth.currentUser?.uid && auth.currentUser?.emailVerified);
}

export async function loadCloudBriefs(): Promise<ResearchBrief[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'briefs';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(30));
    const snapshot = await getDocs(q);
    const items: ResearchBrief[] = [];
    snapshot.forEach((docSnap) => {
      const data = docSnap.data();
      if (data?.payload && typeof data.payload === 'object') {
        items.push(data.payload as ResearchBrief);
      }
    });
    return items.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCloudBrief(brief: ResearchBrief): Promise<boolean> {
  const currentUser = auth.currentUser;
  if (!currentUser?.uid || !currentUser.emailVerified) {
    return false;
  }
  const cleanPayload = sanitizeBriefPayloadForFirestore(brief);
  const docId = sanitizeDocId(cleanPayload.id, 'vb');
  const path = `briefs/${docId}`;
  const ref = doc(db, 'briefs', docId);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        title: cleanPayload.title,
        industry: cleanPayload.industry,
        executiveSummary: cleanPayload.executiveSummary,
        payload: cleanPayload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ownerId: currentUser.uid,
        title: cleanPayload.title,
        targetSubject: cleanPayload.targetSubject,
        industry: cleanPayload.industry,
        language: cleanPayload.language,
        executiveSummary: cleanPayload.executiveSummary,
        payload: cleanPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCloudBrief(briefId: string): Promise<boolean> {
  const currentUser = auth.currentUser;
  if (!currentUser?.uid || !currentUser.emailVerified) {
    return false;
  }
  const docId = sanitizeDocId(briefId, 'vb');
  const path = `briefs/${docId}`;
  try {
    await deleteDoc(doc(db, 'briefs', docId));
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function loadCloudNotes(): Promise<StrategicNoteItem[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'notes';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(40));
    const snapshot = await getDocs(q);
    const notes: StrategicNoteItem[] = [];
    snapshot.forEach((docSnap) => {
      const d = docSnap.data();
      notes.push({
        id: docSnap.id,
        ownerId: String(d.ownerId ?? uid),
        title: String(d.title ?? ''),
        content: String(d.content ?? ''),
        tag: (d.tag as NoteCategoryTag) || 'swot',
        pinned: Boolean(d.pinned),
        briefTitle: String(d.briefTitle ?? ''),
        createdAt: timestampToIso(d.createdAt),
        updatedAt: timestampToIso(d.updatedAt),
      });
    });
    return notes.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createCloudNote(
  draft: {
    id?: string;
    title: string;
    content: string;
    tag: NoteCategoryTag;
    pinned?: boolean;
    briefTitle?: string;
  },
  language: BriefLanguage = 'es',
): Promise<StrategicNoteItem | null> {
  const currentUser = auth.currentUser;
  if (!currentUser?.uid || !currentUser.emailVerified) {
    return null;
  }
  const checked = validateAndSanitizeNoteDraft(draft, language);
  if (!checked.valid || !checked.sanitized) {
    throw new Error(checked.error || 'Invalid note payload.');
  }

  const noteId = sanitizeDocId(
    draft.id || `note_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    'note',
  );
  const path = `notes/${noteId}`;
  const nowIso = new Date().toISOString();

  try {
    await setDoc(doc(db, 'notes', noteId), {
      ownerId: currentUser.uid,
      title: checked.sanitized.title,
      content: checked.sanitized.content,
      tag: checked.sanitized.tag,
      pinned: checked.sanitized.pinned,
      briefTitle: checked.sanitized.briefTitle,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id: noteId,
      ownerId: currentUser.uid,
      ...checked.sanitized,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleCloudNotePin(noteId: string, nextPinned: boolean): Promise<boolean> {
  const currentUser = auth.currentUser;
  if (!currentUser?.uid || !currentUser.emailVerified) {
    return false;
  }
  const cleanId = sanitizeDocId(noteId, 'note');
  const path = `notes/${cleanId}`;
  try {
    await updateDoc(doc(db, 'notes', cleanId), {
      pinned: Boolean(nextPinned),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudNote(noteId: string): Promise<boolean> {
  const currentUser = auth.currentUser;
  if (!currentUser?.uid || !currentUser.emailVerified) {
    return false;
  }
  const cleanId = sanitizeDocId(noteId, 'note');
  const path = `notes/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'notes', cleanId));
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
