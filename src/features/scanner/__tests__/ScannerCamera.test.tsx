// The camera wrapper with expo-camera simulated: it asks for the permission once on first use,
// reports a refusal, reads only EAN-13 and reports nothing while paused.
import { act } from 'react';
import { create, type ReactTestRenderer } from 'react-test-renderer';

import { ScannerCamera } from '../ScannerCamera';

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
const onScanned = jest.fn();
const onPermissionChange = jest.fn();

async function render(paused = false) {
  await act(async () => {
    renderer = create(
      <ScannerCamera paused={paused} torch={false} onScanned={onScanned} onPermissionChange={onPermissionChange} />,
    );
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockPermission.value = null;
});

afterEach(async () => {
  await act(async () => renderer?.unmount());
  renderer = null;
});

describe('ScannerCamera', () => {
  it('asks for the permission on first use (the system dialog)', async () => {
    mockPermission.value = { granted: false, status: 'undetermined', canAskAgain: true };
    await render();
    expect(mockRequest).toHaveBeenCalledTimes(1);
    expect(onPermissionChange).toHaveBeenLastCalledWith('checking');
    expect(renderer!.root.findAllByType('CameraView' as never)).toHaveLength(0);
  });

  it('reports a refusal without asking again', async () => {
    mockPermission.value = { granted: false, status: 'denied', canAskAgain: false };
    await render();
    expect(mockRequest).not.toHaveBeenCalled();
    expect(onPermissionChange).toHaveBeenLastCalledWith('denied');
  });

  it('with the permission, reads only EAN-13 and reports what it reads', async () => {
    mockPermission.value = { granted: true, status: 'granted', canAskAgain: true };
    await render();
    expect(onPermissionChange).toHaveBeenLastCalledWith('granted');
    const camera = renderer!.root.findByType('CameraView' as never);
    expect(camera.props.barcodeScannerSettings).toEqual({ barcodeTypes: ['ean13'] });
    camera.props.onBarcodeScanned({ type: 'ean13', data: '9789584271136' });
    expect(onScanned).toHaveBeenCalledWith('9789584271136');
  });

  it('reports nothing while paused', async () => {
    mockPermission.value = { granted: true, status: 'granted', canAskAgain: true };
    await render(true);
    expect(renderer!.root.findByType('CameraView' as never).props.onBarcodeScanned).toBeUndefined();
  });
});
