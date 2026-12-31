import { migration0001 } from './0001-profiles';
import { migration0002 } from './0002-library';
import { migration0003 } from './0003-sync-cursors';
import { migration0004 } from './0004-community-books';
import { migration0005 } from './0005-loans';
import { migration0006 } from './0006-lists';
import type { Migration } from './types';

export type { Migration } from './types';

/** Every local migration, in order. Add new files as `NNNN-name.ts` and append them here. */
export const MIGRATIONS: readonly Migration[] = [
  migration0001,
  migration0002,
  migration0003,
  migration0004,
  migration0005,
  migration0006,
];

/** The schema version a fully migrated database has. */
export const LATEST_VERSION = MIGRATIONS.length;
