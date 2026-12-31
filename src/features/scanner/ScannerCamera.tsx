import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, type AppStateStatus } from 'react-native';

/**
 * Where the camera permission stands: being read or asked (`checking`), given (`granted`), refused
 * but the system may ask again (`askable`, Android: «Permitir cámara»), or blocked (`blocked`:
 * only Ajustes can give it, «Abrir ajustes»).
 */
export type CameraPermission = 'checking' | 'granted' | 'askable' | 'blocked';

export interface ScannerPermission {
  permission: CameraPermission;
  /** Shows the system dialog again (when `askable`). Never throws. */
  request: () => void;
}

/**
 * The camera permission of the Escáner. On first use it asks once (the system dialog, with the
 * text of app.json); when the Reader comes back to the app (e.g. from Ajustes) it reads it again.
 * A failing ask counts as refused; a failing read changes nothing.
 */
export function useScannerPermission(): ScannerPermission {
  const [response, requestPermission, getPermission] = useCameraPermissions();
  const [failed, setFailed] = useState(false);
  const asked = useRef(false);

  const request = useCallback(() => {
    asked.current = true;
    requestPermission().catch(() => setFailed(true));
  }, [requestPermission]);

  const firstUse = response !== null && !response.granted && response.status === 'undetermined' && response.canAskAgain;
  useEffect(() => {
    if (firstUse && !asked.current) request();
  }, [firstUse, request]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') getPermission().catch(() => undefined);
    });
    return () => subscription.remove();
  }, [getPermission]);

  let permission: CameraPermission;
  if (response?.granted) permission = 'granted';
  else if (failed) permission = 'blocked';
  // Not read yet, or being asked for the first time.
  else if (!response || firstUse) permission = 'checking';
  else permission = response.canAskAgain ? 'askable' : 'blocked';
  return { permission, request };
}

/** Whether the app is in the foreground. */
function useAppActive(): boolean {
  const [state, setState] = useState<AppStateStatus | null>(AppState.currentState as AppStateStatus | null);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', setState);
    return () => subscription.remove();
  }, []);
  return state !== 'background' && state !== 'inactive';
}

export interface ScannerCameraProps {
  /** The Escáner is the screen on top: otherwise the camera stops. */
  focused: boolean;
  /** While a result is looked up or open: the camera stays on screen but reports no code. */
  paused: boolean;
  /** The torch (Linterna). */
  torch: boolean;
  /** A code the camera read (`data` of an EAN-13). */
  onScanned: (data: string) => void;
  /** The camera could not start (then there is no Linterna either). */
  onMountError: () => void;
}

/** Only EAN-13: every ISBN on a back cover is one (978/979). */
const BARCODE_SETTINGS = { barcodeTypes: ['ean13' as const] };

/**
 * The Escáner's camera (Historia 2.10): a thin wrapper of expo-camera's `CameraView`, filling its
 * parent, so the rest of the Escáner can be tested without it. Drawn only with the permission
 * (useScannerPermission); active only while the Escáner is focused and the app in the foreground
 * (Android, without iOS's `active`, closes the camera meanwhile). Only on iPhone and Android: the
 * web gets ScannerCamera.web.tsx, and expo-camera stays out of its bundle.
 */
export function ScannerCamera({ focused, paused, torch, onScanned, onMountError }: ScannerCameraProps) {
  const appActive = useAppActive();
  const active = focused && appActive;
  if (!active && Platform.OS !== 'ios') return null;
  return (
    <CameraView
      style={StyleSheet.absoluteFill}
      facing="back"
      active={active}
      enableTorch={active && torch}
      barcodeScannerSettings={BARCODE_SETTINGS}
      // Paused (or inactive): no handler, so the camera reports nothing (one result at a time).
      onBarcodeScanned={paused || !active ? undefined : (result: BarcodeScanningResult) => onScanned(result.data)}
      onMountError={onMountError}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}
