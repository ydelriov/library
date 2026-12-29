import { appError, err, ok, type Result } from '@/domain/result';

import type { Database } from './database';
import { MIGRATIONS, type Migration } from './migrations';

export interface MigrationOutcome {
  from: number;
  to: number;
}

async function readUserVersion(db: Database): Promise<number> {
  const row = await db.getFirstAsync<{ user_version: unknown }>('PRAGMA user_version', []);
  const version = Number(row?.user_version ?? 0);
  // Never guess: a value that is not a version would re-apply (or skip) migrations.
  if (!Number.isSafeInteger(version) || version < 0) {
    throw new Error('PRAGMA user_version is not a valid version');
  }
  return version;
}

function checkNumbering(migrations: readonly Migration[]): void {
  migrations.forEach((migration, index) => {
    if (migration.version !== index + 1) {
      throw new Error(`Migration ${migration.name} has version ${migration.version}, expected ${index + 1}`);
    }
  });
}

/**
 * Brings the database to the latest schema: applies, in one transaction, only the migrations
 * newer than `PRAGMA user_version` and sets it to the last one applied. Running it again on a
 * migrated database changes nothing. If any step fails, nothing is applied (`db_unavailable`).
 * A database from a newer app version (higher `user_version`) is also `db_unavailable`.
 */
export async function migrate(
  db: Database,
  migrations: readonly Migration[] = MIGRATIONS,
): Promise<Result<MigrationOutcome>> {
  try {
    checkNumbering(migrations);
    const latest = migrations.length;
    const from = await readUserVersion(db);
    if (from > latest) {
      return err(appError('db_unavailable', new Error(`Database version ${from} is newer than ${latest}`)));
    }
    if (from === latest) return ok({ from, to: latest });

    await db.execAsync('BEGIN IMMEDIATE');
    try {
      for (const migration of migrations.slice(from)) {
        await db.execAsync(migration.sql);
      }
      // user_version is part of the transaction: it only moves if every step applied.
      await db.execAsync(`PRAGMA user_version = ${latest}`);
      await db.execAsync('COMMIT');
    } catch (cause) {
      try {
        await db.execAsync('ROLLBACK');
      } catch {
        // The transaction may already be gone; nothing else to undo.
      }
      throw cause;
    }
    return ok({ from, to: latest });
  } catch (cause) {
    return err(appError('db_unavailable', cause));
  }
}
