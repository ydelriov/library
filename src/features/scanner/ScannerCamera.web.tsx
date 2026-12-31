import type { ScannerCameraProps, ScannerPermission } from './ScannerCamera';

export type { CameraPermission, ScannerCameraProps, ScannerPermission } from './ScannerCamera';

/**
 * No Escáner on the web (Historia 2.10): Agregar opens the ISBN field there, and expo-camera never
 * reaches the web bundle. Draws nothing.
 */
export function ScannerCamera(_props: ScannerCameraProps) {
  return null;
}

const NO_CAMERA: ScannerPermission = { permission: 'blocked', request: () => undefined };

export function useScannerPermission(): ScannerPermission {
  return NO_CAMERA;
}
