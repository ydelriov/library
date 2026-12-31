// Perfil with the data hooks simulated: pending changes, refused ones and an expired session.
import '@/i18n';

import { act } from 'react';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { create, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';

import { ProfileScreen } from '../ProfileScreen';

const mockSync = { pending: 0, dead: 0, appOutdated: false, sessionExpired: false };
const mockSignInAgain = jest.fn(async () => {});

jest.mock('@/data/hooks/use-sync-status', () => ({
  useSyncStatus: () => mockSync,
  useSignInAgain: () => mockSignInAgain,
}));

jest.mock('@/data/hooks/use-profile', () => ({
  useProfile: () => ({ status: 'ready', profile: null, reload: () => {} }),
}));

jest.mock('@/data/hooks/use-database-mode', () => ({
  useDatabaseState: () => ({ userId: 'u', mode: 'local', onlineReason: null }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

let renderer: ReactTestRenderer | null = null;

async function render() {
  await act(async () => {
    renderer = create(
      <SafeAreaProvider initialMetrics={METRICS}>
        <ProfileScreen onOpenPolicy={() => {}} signOut={null} />
      </SafeAreaProvider>,
    );
  });
}

function texts(): string[] {
  return renderer!.root.findAllByType(Text).map((node) => String(node.props.children));
}

function pressable(label: string): ReactTestInstance | undefined {
  return renderer!.root.findAll(
    (node) => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function',
  )[0];
}

beforeEach(() => {
  Object.assign(mockSync, { pending: 0, dead: 0, sessionExpired: false });
  mockSignInAgain.mockClear();
});

afterEach(async () => {
  await act(async () => renderer?.unmount());
});

describe('ProfileScreen sync notices', () => {
  it('shows nothing about uploads when everything went up', async () => {
    await render();
    expect(texts().some((text) => text.includes('por subir'))).toBe(false);
    expect(pressable('Volver a entrar')).toBeUndefined();
  });

  it('shows how many changes wait to go up', async () => {
    mockSync.pending = 3;
    await render();
    expect(texts()).toContain('3 cambios por subir');
  });

  it('says when the server refused changes, and offers «Volver a entrar» when the session expired', async () => {
    mockSync.dead = 1;
    mockSync.sessionExpired = true;
    await render();
    expect(texts()).toContain(
      'Algunos cambios no se pudieron guardar en tu cuenta y quedaron solo en este dispositivo.',
    );
    expect(texts()).toContain('Tu sesión venció. Vuelve a entrar para subir tus cambios.');
    await act(async () => pressable('Volver a entrar')!.props.onPress());
    expect(mockSignInAgain).toHaveBeenCalled();
  });
});
