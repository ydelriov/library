import { migration0001 } from './0001-profiles';
import { migration0002 } from './0002-library';
import type { Migration } from './types';

export type { Migration } from './types';

/** Every local migration, in order. Add new files as `NNNN-name.ts` and append them here. */
export const MIGRATIONS: readonly Migration[] = [migration0001, migration0002];

/** The schema version a fully migrated database has. */
export const LATEST_VERSION = MIGRATIONS.length;
