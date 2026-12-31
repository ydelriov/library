import { Redirect } from 'expo-router';

/**
 * No Escáner on the web (Historia 2.10): its address goes to Agregar (the ISBN field), and the
 * Escáner's code (app/escaner.tsx) stays out of the web bundle.
 */
export default function EscanerWebScreen() {
  return <Redirect href="/agregar" />;
}
