import { useCallback, useSyncExternalStore } from 'react';

import {
  signOutFlow,
  type SignOutFlow,
  type SignOutOutcome,
  type SignOutState,
  type StartSignOutOptions,
} from '../auth/sign-out-flow';

export type { SignOutState };

export interface SignOutControls {
  /**
   * `idle`, `preparing`, `uploading` («Subiendo tus cambios…»), `confirm` (the Hoja asks, with the
   * reason and the counts) or `signing-out`. Shared by every button: only one sign-out runs at a time in the app.
   */
  state: SignOutState;
  /** «Cerrar sesión»: uploads first when it can, asks when something would be lost. */
  start: (options?: StartSignOutOptions) => Promise<SignOutOutcome>;
  /** «Cerrar sesión y perderlos». */
  confirm: () => Promise<SignOutOutcome>;
  /** «Reintentar subir» in the Hoja: uploads again and signs out if nothing is left to lose. */
  retry: () => Promise<SignOutOutcome>;
  /** «Cancelar» (and Esc, atrás, «Cerrar»): nothing is touched. */
  cancel: () => void;
}

/**
 * The app's sign-out flow (Historia 2.6) for the UI. The session guard in app/_layout.tsx takes the
 * Reader to the entry once the session is gone; a failure shows a Toast (SignOutConfirmSheet).
 */
export function useSignOut(flow: SignOutFlow = signOutFlow): SignOutControls {
  const state = useSyncExternalStore(flow.subscribe, flow.getState, flow.getState);
  const start = useCallback((options?: StartSignOutOptions) => flow.startSignOut(options), [flow]);
  const confirm = useCallback(() => flow.confirmSignOut(), [flow]);
  const retry = useCallback(() => flow.retryUpload(), [flow]);
  const cancel = useCallback(() => flow.cancelSignOut(), [flow]);
  return { state, start, confirm, retry, cancel };
}
