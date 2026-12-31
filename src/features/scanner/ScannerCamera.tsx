import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { useEffect, useRef } from 'react';
import { AppState, StyleSheet } from 'react-native';

/** Where the camera permission stands: being read or asked, given, or refused (or blocked). */
export type CameraPermission = 'checking' | 'granted' | 'denied';

export interface ScannerCameraProps {
  /** While a result is looked up or open: the camera stays on screen but reports no code. */
  paused: boolean;
  /** The torch (Linterna). */
  torch: boolean;
  /** A code the camera read (`data` of an EAN-13). */
  onScanned: (data: string) => void;
  /** The permission changed (the Escáner shows the camera, a wait, or «Abrir ajustes»). */
  onPermissionChange: (permission: CameraPermission) => void;
}

/** Only EAN-13: every ISBN on a back cover is one (978/979). */
const BARCODE_SETTINGS = { barcodeTypes: ['ean13' as const] };

/**
 * The Escáner's camera (Historia 2.10): a thin wrapper of expo-camera's `CameraView`, filling its
 * parent, so the rest of the Escáner can be tested without it. On first use it asks for the
 * permission (the system dialog, with the text of app.json); when the Reader comes back to the app
 * (e.g. from Ajustes) it reads the permission again. Only on iPhone and Android: the web gets
 * ScannerCamera.web.tsx, and expo-camera stays out of its bundle.
 */
export function ScannerCamera({ paused, torch, onScanned, onPermissionChange }: ScannerCameraProps) {
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  const asked = useRef(false);

  useEffect(() => {
    if (!permission) {
      onPermissionChange('checking');
      return;
    }
    if (permission.granted) {
      onPermissionChange('granted');
      return;
    }
    // Never asked: the system dialog, once. Refused before, or blocked: «Abrir ajustes».
    if (permission.status === 'undetermined' && permission.canAskAgain && !asked.current) {
      asked.current = true;
      onPermissionChange('checking');
      void requestPermission();
      return;
    }
    onPermissionChange('denied');
  }, [onPermissionChange, permission, requestPermission]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void getPermission();
    });
    return () => subscription.remove();
  }, [getPermission]);

  if (!permission?.granted) return null;
  return (
    <CameraView
      style={StyleSheet.absoluteFill}
      facing="back"
      enableTorch={torch}
      barcodeScannerSettings={BARCODE_SETTINGS}
      // Paused: no handler, so the camera reports nothing (one result at a time).
      onBarcodeScanned={paused ? undefined : (result: BarcodeScanningResult) => onScanned(result.data)}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}
