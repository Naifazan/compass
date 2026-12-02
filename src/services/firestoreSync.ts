import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';

export interface FirestoreGrantNote {
  id: string;
  uid: string;
  grantId: string;
  grantTitle: string;
  note: string;
  tags: string[];
  status: 'Active' | 'Archived';
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export function subscribeUserGrantNotes(
  uid: string,
  onData: (notes: FirestoreGrantNote[]) => void,
  onError?: (err: Error) => void
): () => void {
  const path = `users/${uid}/savedNotes`;
  const q = query(collection(db, 'users', uid, 'savedNotes'), orderBy('updatedAt', 'desc'));

  return onSnapshot(
    q,
    (snapshot) => {
      const notes: FirestoreGrantNote[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          uid: String(data.uid || uid),
          grantId: String(data.grantId || ''),
          grantTitle: String(data.grantTitle || ''),
          note: String(data.note || ''),
          tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
          status: data.status === 'Archived' ? 'Archived' : 'Active',
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      });
      onData(notes);
    },
    (err) => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        if (onError && wrapped instanceof Error) {
          onError(wrapped);
        }
      }
    }
  );
}

export async function createUserGrantNote(
  uid: string,
  input: {
    grantId: string;
    grantTitle: string;
    note: string;
    tags: string[];
  }
): Promise<void> {
  const path = `users/${uid}/savedNotes`;
  const sanitizedGrantId = input.grantId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120) || 'general-note';
  const sanitizedTags = input.tags
    .map((t) => t.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 10);

  try {
    await addDoc(collection(db, 'users', uid, 'savedNotes'), {
      uid,
      grantId: sanitizedGrantId,
      grantTitle: input.grantTitle.trim().slice(0, 260) || 'Grant Note',
      note: input.note.trim().slice(0, 4000),
      tags: sanitizedTags,
      status: 'Active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function archiveUserGrantNote(uid: string, note: FirestoreGrantNote): Promise<void> {
  const path = `users/${uid}/savedNotes/${note.id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'savedNotes', note.id), {
      grantTitle: note.grantTitle,
      note: note.note,
      tags: note.tags,
      status: 'Archived',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteUserGrantNote(uid: string, noteId: string): Promise<void> {
  const path = `users/${uid}/savedNotes/${noteId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'savedNotes', noteId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function mirrorChatTurnToFirestore(params: {
  uid: string;
  threadId: string;
  title: string;
  persona: string;
  modelMode: 'fast' | 'general_search' | 'complex_interactive' | 'deep_reasoning';
  userMessage: string;
  assistantMessage: string;
  modelUsed: string;
}): Promise<void> {
  const cleanThreadId = params.threadId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 120) || 'default';
  const threadPath = `users/${params.uid}/chatThreads/${cleanThreadId}`;
  const messagesPath = `${threadPath}/messages`;

  try {
    const threadRef = doc(db, 'users', params.uid, 'chatThreads', cleanThreadId);
    const snap = await getDoc(threadRef);
    if (!snap.exists()) {
      await setDoc(threadRef, {
        uid: params.uid,
        title: params.title.slice(0, 180) || 'Grant Advisor Session',
        persona: params.persona.slice(0, 80),
        modelMode: params.modelMode,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(threadRef, {
        title: params.title.slice(0, 180) || 'Grant Advisor Session',
        persona: params.persona.slice(0, 80),
        modelMode: params.modelMode,
        updatedAt: serverTimestamp(),
      });
    }

    await addDoc(collection(db, 'users', params.uid, 'chatThreads', cleanThreadId, 'messages'), {
      uid: params.uid,
      threadId: cleanThreadId,
      role: 'user',
      content: params.userMessage.slice(0, 12000),
      modelUsed: params.modelUsed.slice(0, 80),
      createdAt: serverTimestamp(),
    });

    await addDoc(collection(db, 'users', params.uid, 'chatThreads', cleanThreadId, 'messages'), {
      uid: params.uid,
      threadId: cleanThreadId,
      role: 'assistant',
      content: params.assistantMessage.slice(0, 12000),
      modelUsed: params.modelUsed.slice(0, 80),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, messagesPath);
  }
}
