import { useIsFocused, useRouter } from 'expo-router';
import { useCallback, useRef } from 'react';

import { BookResult } from '@/features/add-book/BookResult';
import { SaveToLibrary } from '@/features/add-book/SaveToLibrary';
import { ScannerScreen } from '@/features/scanner/ScannerScreen';

/**
 * The Escáner (Historia 2.10): what the Botón Agregar opens on iPhone and Android, on the whole
 * screen without the bottom bar (app/_layout.tsx). It composes the Escáner with the Hoja de
 * Resultado of Agregar (the Libro, its Estado and «Guardar»). «Escribir ISBN» (Agregar with
 * `?modo=isbn`: the ISBN keyboard), «Buscar» (the Buscador of Agregar, Historia 2.11), «Crearlo a
 * mano» and the Ficha of a Libro already in the Biblioteca take its place (closing them still
 * returns to the tab of origin). The web has no Escáner: app/escaner.web.tsx sends this address to
 * Agregar.
 */
export default function EscanerScreen() {
  const router = useRouter();
  const focused = useIsFocused();

  // Leaving once: a second press (closing, or going to Agregar or the Ficha) while leaving must not
  // replace another screen.
  const leaving = useRef(false);
  const leave = useCallback((go: () => void) => {
    if (leaving.current) return;
    leaving.current = true;
    go();
  }, []);

  const close = useCallback(
    () =>
      leave(() => {
        if (router.canGoBack()) router.back();
        else router.replace('/');
      }),
    [leave, router],
  );

  return (
    <ScannerScreen
      focused={focused}
      onClose={close}
      onTypeIsbn={() => leave(() => router.replace({ pathname: '/agregar', params: { modo: 'isbn' } }))}
      onSearch={() => leave(() => router.replace('/agregar'))}
      onCreate={(isbn) => leave(() => router.replace({ pathname: '/agregar', params: { crear: '1', isbn } }))}
      // Pops the Escáner back to the tabs already underneath and opens the Ficha there (no second
      // tabs; without them, it replaces the Escáner with the Ficha).
      onOpenBook={(id) => leave(() => router.dismissTo({ pathname: '/libro/[id]', params: { id } }))}
      renderBook={(book, onSaved) => (
        <>
          <BookResult book={book} />
          <SaveToLibrary key={book.id} book={book} onSaved={onSaved} />
        </>
      )}
    />
  );
}
