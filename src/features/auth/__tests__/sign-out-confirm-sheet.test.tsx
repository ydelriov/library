// The sign-out Hoja shows the reason's text and the counts, including the refused changes.
import '@/i18n';

import { act } from 'react';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { create, type ReactTestRenderer } from 'react-test-renderer';

import { createSignOutFlow } from '@/data/auth/sign-out-flow';
import { ok } from '@/domain/result';

import { SignOutConfirmSheet } from '../SignOutConfirmSheet';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const USER = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

function texts(renderer: ReactTestRenderer): string[] {
  return renderer.root
    .findAllByType(Text)
    .map((node) => node.props.children)
    .filter((child): child is string => typeof child === 'string');
}

it('offline with 2 pending and 1 refused: EXPERIENCE’s sentence and both counts', async () => {
  const flow = createSignOutFlow({
    getDatabaseState: () => ({ userId: USER, mode: 'local', onlineReason: null }),
    openDatabase: async () => {},
    readOutboxCounts: async () => ok({ pending: 2, dead: 1 }),
    readStoredUserId: async () => USER,
    flush: async () => {},
    isOnline: () => false,
    onConnectivityChange: () => () => {},
    isSessionExpired: () => false,
    signOut: async () => ok(undefined),
    deleteSessionDatabase: async () => {},
    forgetInitialPull: () => {},
    setSessionExpired: () => {},
    track: () => {},
  });
  let renderer: ReactTestRenderer | null = null;
  await act(async () => {
    renderer = create(
      <SafeAreaProvider initialMetrics={METRICS}>
        <SignOutConfirmSheet flow={flow} />
      </SafeAreaProvider>,
    );
  });
  await act(async () => {
    await flow.startSignOut();
  });
  const shown = texts(renderer!);
  expect(shown).toContain('Tienes cambios sin subir. Si cierras sesión sin conexión, se perderán.');
  expect(shown).toContain('2 cambios por subir y 1 cambio que no se pudo guardar.');
  expect(renderer!.root.findAllByProps({ accessibilityLabel: 'Cerrar sesión y perderlos' }).length).toBeGreaterThan(0);
  expect(renderer!.root.findAllByProps({ accessibilityLabel: 'Reintentar subir' }).length).toBeGreaterThan(0);
  await act(async () => renderer!.unmount());
});
