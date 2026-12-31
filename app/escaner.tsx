import { Redirect, useRouter } from 'expo-router';
import { useCallback, useRef } from 'react';
import { Platform } from 'react-native';

import { BookResult } from '@/features/add-book/BookResult';
import { SaveToLibrary } from '@/features/add-book/SaveToLibrary';
import { ScannerScreen } from '@/features/scanner/ScannerScreen';

/**
 * The Escáner (Historia 2.10): what the Botón Agregar opens on iPhone and Android, on the whole
 * screen without the bottom bar (app/_layout.tsx). It composes the Escáner with the Hoja de
 * Resultado of Agregar (the Libro, its Estado and «Guardar»). «Escribir ISBN» and «Crearlo a mano»
 * take its place with Agregar (closing it still returns to the tab of origin); a Libro already in
 * the Biblioteca opens its Ficha. No Escáner on the web: this address goes to Agregar.
 */
export default function EscanerScreen() {
  const router = useRouter();

  // Closing once: a second press while leaving must not replace the origin tab.
  const closing = useRef(false);
  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);

  if (Platform.OS === 'web') return <Redirect href="/agregar" />;

  return (
    <ScannerScreen
      onClose={close}
      onTypeIsbn={() => router.replace('/agregar')}
      onCreate={(isbn) => router.replace({ pathname: '/agregar', params: { crear: '1', isbn } })}
      onOpenBook={(id) => router.navigate({ pathname: '/libro/[id]', params: { id } })}
      renderBook={(book, onSaved) => (
        <>
          <BookResult book={book} />
          <SaveToLibrary key={book.id} book={book} onSaved={onSaved} />
        </>
      )}
    />
  );
}
