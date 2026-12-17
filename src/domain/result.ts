/**
 * Stable error codes returned by src/data. They are data, not text: the UI translates
 * each one with `t('errors.<code>')`.
 */
export type AppErrorCode =
  | 'auth_cancelled'
  | 'auth_network'
  | 'auth_in_progress'
  | 'auth_play_services'
  | 'auth_not_configured'
  | 'auth_unknown';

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
