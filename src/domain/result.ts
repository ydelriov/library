/**
 * Stable error codes returned by src/data. They are data, not text: the UI translates
 * each one with `t('errors.<code>')`.
 */
export const APP_ERROR_CODES = [
  'auth_cancelled',
  'auth_network',
  'auth_in_progress',
  'auth_play_services',
  'auth_not_configured',
  'auth_unknown',
  'catalog_invalid_isbn',
  'catalog_not_found',
  'catalog_network',
  'catalog_session',
  'catalog_unknown',
  'catalog_invalid_query',
  'catalog_aborted',
  'consent_network',
  'consent_unknown',
  'db_unavailable',
  'db_write_failed',
  'profile_network',
  'profile_unknown',
  'sync_network',
  'sync_session',
  'sync_unknown',
  'sync_rejected',
  'app_outdated',
  'account_deleted',
  'library_row_missing',
  'book_rejected',
  'book_in_review',
  'book_rate_limited',
  'cover_permission',
  'cover_failed',
  'loan_invalid',
  'loan_not_allowed',
  'list_name_invalid',
  'list_name_duplicate',
  'list_missing',
  'list_changed_elsewhere',
] as const;

export type AppErrorCode = (typeof APP_ERROR_CODES)[number];

/** Whether an untrusted value (for example a URL parameter) is a known error code. */
export function isAppErrorCode(value: unknown): value is AppErrorCode {
  return (APP_ERROR_CODES as readonly unknown[]).includes(value);
}

export interface AppError {
  code: AppErrorCode;
  /** Original error, for logs only. Never shown to the Reader. */
  cause?: unknown;
}

export type Result<T, E = AppError> = { ok: true; value: T } | { ok: false; error: E };

export function ok<T>(value: T): Result<T, never> {
  return { ok: true, value };
}

export function err<E = AppError>(error: E): Result<never, E> {
  return { ok: false, error };
}

export function appError(code: AppErrorCode, cause?: unknown): AppError {
  return cause === undefined ? { code } : { code, cause };
}
