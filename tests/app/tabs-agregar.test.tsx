// The Botón Agregar of the bottom bar (app/(tabs)/_layout.tsx): the Escáner on iPhone and Android,
// the ISBN field on the web (Historia 2.10).
import '@/i18n';

import { act } from 'react';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { create, type ReactTestRenderer } from 'react-test-renderer';

import TabsLayout from '../../app/(tabs)/_layout';
import { addFlowPath } from '@/ui/navigation/destinations';

const mockRouter = { push: jest.fn() };

jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));
jest.mock('expo-router/js-tabs', () => {
  const routes = ['index', 'biblioteca', 'descubrir', 'perfil'].map((name) => ({ name, key: `${name}-key` }));
  const Tabs = ({ tabBar }: { tabBar: (props: unknown) => unknown }) =>
    tabBar({
      state: { routes, index: 0 },
      emitter: { emit: () => ({ defaultPrevented: false }) },
      navigateToTab: () => undefined,
      insets: { top: 0, bottom: 0, left: 0, right: 0 },
    });
  Tabs.Screen = function Screen() {
    return null;
  };
  return { Tabs };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

let renderer: ReactTestRenderer | null = null;

afterEach(async () => {
  await act(async () => renderer?.unmount());
  renderer = null;
  jest.restoreAllMocks();
  mockRouter.push.mockReset();
});

async function pressAgregar() {
  await act(async () => {
    renderer = create(
      <SafeAreaProvider initialMetrics={METRICS}>
        <TabsLayout />
      </SafeAreaProvider>,
    );
  });
  const add = renderer!.root.findAll(
    (node) => node.props.accessibilityLabel === 'Agregar' && typeof node.props.onPress === 'function',
  )[0];
  await act(async () => add.props.onPress());
}

describe('Botón Agregar', () => {
  it.each(['ios', 'android'] as const)('opens the Escáner on %s', async (os) => {
    jest.replaceProperty(Platform, 'OS', os);
    await pressAgregar();
    expect(mockRouter.push).toHaveBeenCalledWith('/escaner');
  });

  it('opens the ISBN field on the web', async () => {
    jest.replaceProperty(Platform, 'OS', 'web');
    await pressAgregar();
    expect(mockRouter.push).toHaveBeenCalledWith('/agregar');
  });

  it('chooses by platform', () => {
    expect(addFlowPath('web')).toBe('/agregar');
    expect(addFlowPath('ios')).toBe('/escaner');
    expect(addFlowPath('android')).toBe('/escaner');
  });
});
