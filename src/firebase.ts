import { initializeApp } from 'firebase/app';
import {
  doc,
  type Firestore,
  type FirestoreSettings,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

const firestoreSettings: FirestoreSettings = {
  experimentalAutoDetectLongPolling: true,
  ignoreUndefinedProperties: true,
};

let firestoreInstance: Firestore;
try {
  firestoreInstance = initializeFirestore(
    app,
    firestoreSettings,
    firebaseConfig.firestoreDatabaseId
  );
} catch {
  firestoreInstance = getFirestore(app, firebaseConfig.firestoreDatabaseId);
}
export const db = firestoreInstance;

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
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testConnection(): Promise<boolean> {
  const probe = async () => {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  };

  try {
    return await probe();
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return false;
      }
      await new Promise((resolve) => setTimeout(resolve, 1200));
      try {
        return await probe();
      } catch (retryError) {
        if (
          retryError instanceof Error &&
          retryError.message.includes('the client is offline')
        ) {
          console.error('Please check your Firebase configuration.');
        }
      }
    }
    return false;
  }
}

void testConnection();
