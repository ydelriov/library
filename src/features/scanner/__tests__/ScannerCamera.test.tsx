// The camera wrapper with expo-camera simulated: the permission is asked once on first use, read
// again when the app comes back, and its failures handled; the camera reads only EAN-13, reports
// nothing while paused and stops when the Escáner is not focused.
import { act } from 'react';
import { AppState, Text } from 'react-native';
import { create, type ReactTestRenderer } from 'react-test-renderer';

import { ScannerCamera, useScannerPermission, type ScannerPermission } from '../ScannerCamera';

type Permission = { granted: boolean; status: string; canAskAgain: boolean } | null;

const mockPermission: { value: Permission } = { value: null };
const mockRequest = jest.fn();
const mockGet = jest.fn();

jest.mock('expo-camera', () => ({
  CameraView: 'CameraView',
  useCameraPermissions: () => [mockPermission.value, mockRequest, mockGet],
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let renderer: ReactTestRenderer | null = null;
let appStateListener: ((state: string) => void) | null = null;
const seen: { value: ScannerPermission | null } = { value: null };
const remember = (value: ScannerPermission) => {
  seen.value = value;
};

function Probe() {
  const permission = useScannerPermission();
  remember(permission);
  return <Text>{permission.permission}</Text>;
}

async function renderPermission() {
  await act(async () => {
    renderer = create(<Probe />);
  });
}

const onScanned = jest.fn();
const onMountError = jest.fn();

async function renderCamera({ paused = false, focused = true } = {}) {
  await act(async () => {
    renderer = create(
      <ScannerCamera focused={focused} paused={paused} torch onScanned={onScanned} onMountError={onMountError} />,
    );
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockPermission.value = null;
  mockRequest.mockResolvedValue(undefined);
  mockGet.mockResolvedValue(undefined);
  appStateListener = null;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
    appStateListener = listener as (state: string) => void;
    return { remove: jest.fn() } as never;
  });
});

afterEach(async () => {
  await act(async () => renderer?.unmount());
  renderer = null;
  jest.restoreAllMocks();
});

describe('useScannerPermission', () => {
  it('asks once on first use (the system dialog) and waits meanwhile', async () => {
    mockPermission.value = { granted: false, status: 'undetermined', canAskAgain: true };
    await renderPermission();
    expect(mockRequest).toHaveBeenCalledTimes(1);
    expect(seen.value!.permission).toBe('checking');
    await act(async () => renderer!.update(<Probe />));
    expect(mockRequest).toHaveBeenCalledTimes(1);
  });

  it('refused but askable (Android): «Permitir cámara» asks again', async () => {
    mockPermission.value = { granted: false, status: 'denied', canAskAgain: true };
    await renderPermission();
    expect(mockRequest).not.toHaveBeenCalled();
    expect(seen.value!.permission).toBe('askable');
    await act(async () => seen.value!.request());
    expect(mockRequest).toHaveBeenCalledTimes(1);
  });

  it('blocked: only Ajustes can give it', async () => {
    mockPermission.value = { granted: false, status: 'denied', canAskAgain: false };
    await renderPermission();
    expect(seen.value!.permission).toBe('blocked');
  });

  it('a failing ask counts as refused', async () => {
    mockPermission.value = { granted: false, status: 'undetermined', canAskAgain: true };
    mockRequest.mockRejectedValue(new Error('no activity'));
    await renderPermission();
    expect(seen.value!.permission).toBe('blocked');
  });

  it('reads it again when the app comes back (e.g. from Ajustes), ignoring a failing read', async () => {
    mockPermission.value = { granted: false, status: 'denied', canAskAgain: false };
    mockGet.mockRejectedValue(new Error('gone'));
    await renderPermission();
    await act(async () => appStateListener!('background'));
    expect(mockGet).not.toHaveBeenCalled();
    await act(async () => appStateListener!('active'));
    expect(mockGet).toHaveBeenCalledTimes(1);
  });
});

describe('ScannerCamera', () => {
  it('reads only EAN-13 and reports what it reads', async () => {
    await renderCamera();
    const camera = renderer!.root.findByType('CameraView' as never);
    expect(camera.props.barcodeScannerSettings).toEqual({ barcodeTypes: ['ean13'] });
    expect(camera.props.active).toBe(true);
    expect(camera.props.enableTorch).toBe(true);
    camera.props.onBarcodeScanned({ type: 'ean13', data: '9789584271136' });
    expect(onScanned).toHaveBeenCalledWith('9789584271136');
    camera.props.onMountError({ message: 'busy' });
    expect(onMountError).toHaveBeenCalledTimes(1);
  });

  it('reports nothing while paused', async () => {
    await renderCamera({ paused: true });
    expect(renderer!.root.findByType('CameraView' as never).props.onBarcodeScanned).toBeUndefined();
  });

  it('stops while the Escáner is not focused or the app is in the background', async () => {
    await renderCamera({ focused: false });
    let camera = renderer!.root.findByType('CameraView' as never);
    expect(camera.props.active).toBe(false);
    expect(camera.props.enableTorch).toBe(false);
    expect(camera.props.onBarcodeScanned).toBeUndefined();
    await act(async () => renderer!.unmount());
    await renderCamera();
    await act(async () => appStateListener!('background'));
    camera = renderer!.root.findByType('CameraView' as never);
    expect(camera.props.active).toBe(false);
  });
});
