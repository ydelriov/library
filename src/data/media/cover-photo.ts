import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { appError, err, ok, type Result } from '@/domain/result';

/** Longest side of an uploaded cover (DESIGN: compressed before it leaves the phone). */
export const COVER_MAX_SIDE = 1024;
/** JPEG quality of an uploaded cover. */
export const COVER_QUALITY = 0.7;

export type CoverPhotoSource = 'library' | 'camera';

/**
 * The size to resize a photo to so that its longest side is at most COVER_MAX_SIDE, keeping its
 * proportions; null when it is already small enough. An unknown size (not positive) is bounded
 * too: COVER_MAX_SIDE on its width.
 */
export function coverResize(width: number, height: number): { width: number } | { height: number } | null {
  if (!(width > 0) || !(height > 0)) return { width: COVER_MAX_SIDE };
  if (Math.max(width, height) <= COVER_MAX_SIDE) return null;
  return width >= height ? { width: COVER_MAX_SIDE } : { height: COVER_MAX_SIDE };
}

/**
 * Asks the Reader for a cover photo of a Libro created by hand (Historia 2.9): from their photos
 * or, on the phone, with the camera. Returns it compressed (JPEG, longest side ≤ 1024 px) as a
 * `data:image/jpeg;base64,…` URI, kept in the local database until it is uploaded; null when the
 * Reader cancels. Errors: `cover_permission` (the camera was not allowed), `cover_failed` (the photo
 * could not be read or compressed).
 */
export async function pickCoverPhoto(source: CoverPhotoSource): Promise<Result<string | null>> {
  try {
    if (source === 'camera') {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) return err(appError('cover_permission'));
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1, allowsEditing: false };
    const picked =
      source === 'camera'
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
    if (picked.canceled || !picked.assets?.[0]) return ok(null);
    // The real size, read from the image itself (the picker's may be missing or wrong).
    let image = await ImageManipulator.manipulate(picked.assets[0].uri).renderAsync();
    const size = coverResize(image.width, image.height);
    if (size) image = await ImageManipulator.manipulate(image).resize(size).renderAsync();
    const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: COVER_QUALITY, base64: true });
    if (!saved.base64) return err(appError('cover_failed', new Error('No image data')));
    return ok(`data:image/jpeg;base64,${saved.base64}`);
  } catch (cause) {
    return err(appError('cover_failed', cause));
  }
}
