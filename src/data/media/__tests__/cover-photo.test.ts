import { COVER_MAX_SIDE, pickCoverPhoto } from '../cover-photo';

const mockPicker = { launchImageLibraryAsync: jest.fn(), launchCameraAsync: jest.fn(), requestCameraPermissionsAsync: jest.fn() };
const mockResizes: unknown[] = [];
const mockSaves: unknown[] = [];
let mockFirst = { width: 4000, height: 3000 };

jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: (...args: unknown[]) => mockPicker.launchImageLibraryAsync(...args),
  launchCameraAsync: (...args: unknown[]) => mockPicker.launchCameraAsync(...args),
  requestCameraPermissionsAsync: (...args: unknown[]) => mockPicker.requestCameraPermissionsAsync(...args),
}));

jest.mock('expo-image-manipulator', () => {
  const image = (width: number, height: number) => ({
    width,
    height,
    saveAsync: async (options: unknown) => {
      mockSaves.push(options);
      return { base64: 'QUJD' };
    },
  });
  return {
    SaveFormat: { JPEG: 'jpeg' },
    ImageManipulator: {
      manipulate: (source: unknown) => {
        let size: { width?: number; height?: number } | null = null;
        const context = {
          resize(next: { width?: number; height?: number }) {
            size = next;
            mockResizes.push(next);
            return context;
          },
          async renderAsync() {
            if (typeof source === 'string') return image(mockFirst.width, mockFirst.height);
            return image(size?.width ?? 0, size?.height ?? 0);
          },
        };
        return context;
      },
    },
  };
});

beforeEach(() => {
  mockResizes.length = 0;
  mockSaves.length = 0;
  mockFirst = { width: 4000, height: 3000 };
  // The picker says nothing about the size: the real one is read from the image.
  mockPicker.launchImageLibraryAsync.mockResolvedValue({ canceled: false, assets: [{ uri: 'file:///p.heic', width: 0, height: 0 }] });
});

describe('pickCoverPhoto', () => {
  it('reads the real size and brings the longest side to 1024, as a JPEG data URI', async () => {
    expect(await pickCoverPhoto('library')).toEqual({ ok: true, value: 'data:image/jpeg;base64,QUJD' });
    expect(mockResizes).toEqual([{ width: COVER_MAX_SIDE }]);
    expect(mockSaves).toEqual([{ format: 'jpeg', compress: 0.7, base64: true }]);
  });

  it('leaves a small photo at its size', async () => {
    mockFirst = { width: 600, height: 900 };
    await pickCoverPhoto('library');
    expect(mockResizes).toEqual([]);
  });

  it('answers null when the Reader cancels, and cover_permission without the camera', async () => {
    mockPicker.launchImageLibraryAsync.mockResolvedValue({ canceled: true, assets: null });
    expect(await pickCoverPhoto('library')).toEqual({ ok: true, value: null });
    mockPicker.requestCameraPermissionsAsync.mockResolvedValue({ granted: false });
    expect(await pickCoverPhoto('camera')).toMatchObject({ ok: false, error: { code: 'cover_permission' } });
  });
});
