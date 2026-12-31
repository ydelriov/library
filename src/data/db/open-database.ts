import { deleteDatabaseAsync, openDatabaseAsync } from 'expo-sqlite';

import { databaseFileName, type OpenedDatabase } from './database';

/**
 * iPhone and Android: opens (creating it the first time) the file `library-<uid>.db` in the app's
 * private database directory. Throws when the file cannot be opened; session-database.ts turns that
 * into `db_unavailable`. See open-database.web.ts for the browser.
 */
export async function openReaderDatabase(userId: string): Promise<OpenedDatabase> {
  const db = await openDatabaseAsync(databaseFileName(userId));
  return { kind: 'local', db };
}

/** Web only (open-database.web.ts): frees the tab lock. Nothing to release on the phone. */
export function releaseTabLock(): void {}

/** Deletes the Reader's database file (account deleted). Call with the database closed. */
export async function deleteReaderDatabase(userId: string): Promise<void> {
  await deleteDatabaseAsync(databaseFileName(userId));
}
