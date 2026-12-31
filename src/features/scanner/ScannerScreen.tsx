import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { track } from '@/data/analytics/events';
import { lookupIsbn, type CatalogLookup } from '@/data/catalog/catalog';
import { useReadUserBook } from '@/data/hooks/use-user-book';
import { useSignOut } from '@/data/hooks/use-sign-out';
import { useSignInAgain } from '@/data/hooks/use-sync-status';
import type { CatalogBook } from '@/domain/catalog';
import { formatIsbn13 } from '@/domain/isbn';
import { appError, err, ok, type Result } from '@/domain/result';
import type { UserBook } from '@/domain/user-book';
import { headingProps, visuallyHidden } from '@/ui/accessibility';
import { Button } from '@/ui/Button';
import { IconButton } from '@/ui/IconButton';
import { LoadingIndicator } from '@/ui/LoadingIndicator';
import { NoticeBanner } from '@/ui/NoticeBanner';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import { showToast } from '@/ui/Toast';
import { useColors } from '@/ui/theme';
import { rounded, spacing } from '@/ui/tokens';

import {
  decideScanOutcome,
  readScannedCode,
  scanCompletion,
  shouldHandleScan,
  type LastScan,
  type ScanOutcome,
} from './scan-decision';
import { ScannerCamera, useScannerPermission } from './ScannerCamera';
import { scanFeedback } from './scan-feedback';

export interface ScannerScreenProps {
  /** The Escáner is the screen on top: otherwise the camera stops. */
  focused: boolean;
  /** «Cerrar» (and after saving): back to the tab Agregar came from. */
  onClose: () => void;
  /** «Escribir ISBN»: the Buscador of Agregar, to write the ISBN (Historia 2.2). */
  onTypeIsbn: () => void;
  /** «Buscar»: the Buscador of Agregar, by title, author or ISBN (Historia 2.11). */
  onSearch: () => void;
  /** «Crearlo a mano»: «Crear Libro» (Historia 2.9) with the ISBN read. */
  onCreate: (isbn13: string) => void;
  /** Opens the Ficha of a Libro already in the Biblioteca. */
  onOpenBook: (bookId: string) => void;
  /**
   * The Libro found with the Selector de Estado and «Guardar» (the Hoja de Resultado of Agregar,
   * composed in app/: a feature does not import another). `onSaved` once it is saved.
   */
  renderBook: (book: CatalogBook, onSaved: () => void) => ReactNode;
}

type Phase =
  | { kind: 'scanning' }
  | { kind: 'looking'; isbn13: string }
  | { kind: 'outcome'; outcome: Exclude<ScanOutcome, { kind: 'in_library' }> }
  /** Going to the Ficha (already in the Biblioteca): nothing else is read meanwhile. */
  | { kind: 'leaving' };

/** How long «Ese código no es un ISBN.» stays on screen. */
const NOTICE_MS = 3000;

/** Never throws: a failing read of the Biblioteca is `db_unavailable`. */
async function safeRead(read: (bookId: string) => Promise<Result<UserBook | null>>, bookId: string): Promise<Result<boolean>> {
  try {
    const row = await read(bookId);
    return row.ok ? ok(row.value !== null) : row;
  } catch (cause) {
    return err(appError('db_unavailable', cause));
  }
}

/** Never throws: an unexpected failure is `catalog_unknown`, so the wait always ends. */
async function safeLookup(isbn13: string): Promise<Result<CatalogLookup>> {
  try {
    return await lookupIsbn(isbn13, { trigger: 'scan' });
  } catch (cause) {
    return err(appError('catalog_unknown', cause));
  }
}

/**
 * The Escáner (Historia 2.10, iPhone and Android only): the camera on the whole screen with a guide,
 * «Cerrar», «Linterna», «Escribir ISBN» and «Buscar» (Historia 2.11) always there. Reading an ISBN
 * pauses the camera, vibrates and looks it up in the Catálogo; the answer opens in a Hoja (the Libro
 * with its Estado and «Guardar»; not found or without connection, «Crearlo a mano» with the ISBN
 * filled), and closing it goes on scanning. A Libro already in the Biblioteca opens its Ficha with a
 * Toast. A code that is not an ISBN says so and the camera goes on. Without the camera permission:
 * why, «Abrir ajustes» (or, when the system may ask again, «Permitir cámara»), «Escribir ISBN» and
 * «Buscar». What is read and what is found is announced to screen readers.
 */
export function ScannerScreen({
  focused,
  onClose,
  onTypeIsbn,
  onSearch,
  onCreate,
  onOpenBook,
  renderBook,
}: ScannerScreenProps) {
  const { t } = useTranslation();
  const colors = useColors();
  const readUserBook = useReadUserBook();
  const signInAgain = useSignInAgain();
  const signingOut = useSignOut().state.phase !== 'idle';

  const { permission, request: requestPermission } = useScannerPermission();
  const [torch, setTorch] = useState(false);
  // The camera could not start: no Linterna either.
  const [cameraFailed, setCameraFailed] = useState(false);
  const [phase, setPhase] = useState<Phase>({ kind: 'scanning' });
  // `key` restarts its timer when the same notice comes again.
  const [notice, setNotice] = useState<{ text: string; key: number } | null>(null);
  // What screen readers hear (the ISBN read, the result).
  const [announcement, setAnnouncement] = useState('');

  // Whether a result is being looked up or open (or the Escáner is leaving): read in the camera's
  // callback, which may run again before the next render. True from a valid read until the result
  // closes.
  const busy = useRef(false);
  const last = useRef<LastScan | null>(null);
  // ISBNs already counted in `scan_completed` / `scan_unresolved` during this visit.
  const counted = useRef(new Set<string>());
  // Only the answer to the latest lookup counts; leaving the Escáner drops any pending one.
  const latest = useRef(0);
  useEffect(
    () => () => {
      latest.current += 1;
    },
    [],
  );

  const noticeKey = notice?.key ?? null;
  useEffect(() => {
    if (noticeKey === null) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [noticeKey]);

  // The torch only lights while the camera can scan: off without the permission or the camera
  // (and it stays off when they come back).
  const torchUsable = permission === 'granted' && !cameraFailed;
  if (torch && !torchUsable) setTorch(false);

  // Back on the Escáner (safety net): a visit that was leaving goes on scanning.
  const [wasFocused, setWasFocused] = useState(focused);
  if (focused !== wasFocused) {
    setWasFocused(focused);
    if (focused && phase.kind === 'leaving') setPhase({ kind: 'scanning' });
  }
  // `busy` follows the phase once it is on screen (handlers also set it at once).
  useEffect(() => {
    busy.current = phase.kind !== 'scanning';
  }, [phase]);

  const close = useCallback(() => {
    setTorch(false);
    onClose();
  }, [onClose]);

  const look = useCallback(
    async (isbn13: string) => {
      const request = ++latest.current;
      busy.current = true;
      // The Hoja covers the camera: the torch goes off.
      setTorch(false);
      setPhase({ kind: 'looking', isbn13 });
      const result = await safeLookup(isbn13);
      if (request !== latest.current) return;
      let library: Result<boolean> | null = null;
      if (result.ok) {
        library = await safeRead(readUserBook, result.value.book.id);
        if (request !== latest.current) return;
      }
      const outcome = decideScanOutcome(isbn13, result, library);
      // Coverage of the Catálogo for scanned Libros, once per ISBN per visit: never the ISBN.
      const completion = scanCompletion(outcome);
      if (completion && !counted.current.has(isbn13)) {
        counted.current.add(isbn13);
        track('scan_completed', completion);
        if (!completion.resolved) track('scan_unresolved', {});
      }
      if (outcome.kind === 'in_library') {
        setPhase({ kind: 'leaving' });
        setAnnouncement(t('escaner.inLibrary'));
        showToast(t('escaner.inLibrary'));
        onOpenBook(outcome.bookId);
        return;
      }
      setPhase({ kind: 'outcome', outcome });
      setAnnouncement(
        outcome.kind === 'show'
          ? t('escaner.found', { title: outcome.lookup.book.title })
          : outcome.kind === 'not_found'
            ? t('escaner.notFoundTitle')
            : outcome.kind === 'offline'
              ? t('escaner.offlineTitle')
              : outcome.kind === 'session'
                ? t('escaner.sessionTitle')
                : t('escaner.errorTitle'),
      );
    },
    [onOpenBook, readUserBook, t],
  );

  const onScanned = useCallback(
    (data: string) => {
      const now = Date.now();
      const handle = shouldHandleScan(data, now, last.current, busy.current);
      // The same code still in front of the camera keeps being ignored.
      if (!busy.current && last.current?.data === data) last.current.at = now;
      if (!handle) return;
      last.current = { data, at: now };
      const code = readScannedCode(data);
      if (code.kind === 'not_isbn') {
        setNotice({ text: t('escaner.notIsbn'), key: now });
        setAnnouncement(t('escaner.notIsbn'));
        return;
      }
      setNotice(null);
      scanFeedback();
      setAnnouncement(t('escaner.read', { isbn: formatIsbn13(code.isbn13) }));
      void look(code.isbn13);
    },
    [look, t],
  );

  // Closing the result goes on scanning; the code just read stays ignored a moment.
  const closeResult = useCallback(() => {
    latest.current += 1;
    if (last.current) last.current.at = Date.now();
    busy.current = false;
    setPhase({ kind: 'scanning' });
  }, []);

  const renderOutcome = (outcome: Exclude<ScanOutcome, { kind: 'in_library' }>): ReactNode => {
    switch (outcome.kind) {
      case 'show':
        return renderBook(outcome.lookup.book, close);
      case 'not_found':
      case 'offline': {
        const { isbn13 } = outcome;
        const offline = outcome.kind === 'offline';
        return (
          <>
            <NoticeBanner
              icon
              text={t(offline ? 'escaner.offline' : 'escaner.notFound', { isbn: formatIsbn13(isbn13) })}
              action={
                offline
                  ? { label: t('escaner.retry'), hint: t('escaner.retryHint'), onPress: () => void look(isbn13) }
                  : undefined
              }
            />
            <Button
              label={t('escaner.createManually')}
              hint={t('escaner.createManuallyHint')}
              onPress={() => onCreate(isbn13)}
            />
          </>
        );
      }
      case 'session':
        return (
          <>
            <NoticeBanner icon text={t('escaner.session', { isbn: formatIsbn13(outcome.isbn13) })} />
            <Button
              variant="secondary"
              label={t('agregar.signIn')}
              hint={t('agregar.signInHint')}
              loading={signingOut}
              loadingLabel={t('agregar.signingIn')}
              onPress={() => void signInAgain()}
            />
          </>
        );
      case 'error': {
        const { isbn13 } = outcome;
        return (
          <NoticeBanner
            icon
            tone="error"
            text={t(`errors.${outcome.code}`)}
            action={{ label: t('escaner.retry'), hint: t('escaner.retryHint'), onPress: () => void look(isbn13) }}
          />
        );
      }
    }
  };

  const sheetTitle =
    phase.kind === 'looking'
      ? t('escaner.searching', { isbn: formatIsbn13(phase.isbn13) })
      : phase.kind !== 'outcome'
        ? ''
        : phase.outcome.kind === 'show'
          ? t('escaner.foundTitle')
          : phase.outcome.kind === 'not_found'
            ? t('escaner.notFoundTitle')
            : phase.outcome.kind === 'offline'
              ? t('escaner.offlineTitle')
              : phase.outcome.kind === 'session'
                ? t('escaner.sessionTitle')
                : t('escaner.errorTitle');

  const denied = permission === 'askable' || permission === 'blocked';
  return (
    <View style={[styles.root, { backgroundColor: colors.scannerBg }]}>
      {permission === 'granted' ? (
        <ScannerCamera
          focused={focused}
          paused={phase.kind !== 'scanning'}
          torch={torch && torchUsable && phase.kind === 'scanning'}
          onScanned={onScanned}
          onMountError={() => setCameraFailed(true)}
        />
      ) : null}
      <SafeAreaView style={styles.overlay}>
        <View style={styles.top}>
          <IconButton icon="cerrar" label={t('escaner.close')} hint={t('escaner.closeHint')} onPress={close} />
          <Text variant="headline-lg" {...headingProps(1)} style={visuallyHidden}>
            {t('escaner.title')}
          </Text>
          {torchUsable ? (
            <IconButton
              icon="linterna"
              label={t('escaner.torch')}
              hint={torch ? t('escaner.torchOffHint') : t('escaner.torchOnHint')}
              selected={torch}
              onPress={() => setTorch((on) => !on)}
            />
          ) : null}
        </View>

        <View style={styles.middle}>
          {denied ? (
            <View style={[styles.panel, { backgroundColor: colors.surface }]}>
              <Text variant="title" {...headingProps(2)}>
                {t('escaner.deniedTitle')}
              </Text>
              <Text variant="body">{t(permission === 'askable' ? 'escaner.deniedAskable' : 'escaner.denied')}</Text>
              {permission === 'askable' ? (
                <Button label={t('escaner.allowCamera')} hint={t('escaner.allowCameraHint')} onPress={requestPermission} />
              ) : (
                <Button
                  label={t('escaner.openSettings')}
                  hint={t('escaner.openSettingsHint')}
                  onPress={() => void Linking.openSettings().catch(() => undefined)}
                />
              )}
            </View>
          ) : permission === 'checking' ? (
            <View style={[styles.panel, { backgroundColor: colors.surface }]}>
              <LoadingIndicator label={t('escaner.checking')} />
            </View>
          ) : (
            <>
              {/* The guide: decorative. */}
              <View
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
                aria-hidden
                style={[styles.guide, { borderColor: colors.scannerGuide }]}
              />
              <View style={[styles.pill, { backgroundColor: colors.surface }]}>
                <Text variant="body">{t('escaner.aim')}</Text>
              </View>
            </>
          )}
          {notice ? (
            <View style={[styles.pill, { backgroundColor: colors.surface }]}>
              <Text variant="body">{notice.text}</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.bottom}>
          {/* The ways without the camera are always there. */}
          <Button
            variant={denied ? 'secondary' : 'primary'}
            label={t('escaner.typeIsbn')}
            hint={t('escaner.typeIsbnHint')}
            onPress={onTypeIsbn}
          />
          <Button variant="secondary" label={t('escaner.search')} hint={t('escaner.searchHint')} onPress={onSearch} />
        </View>
      </SafeAreaView>

      <Text
        role="status"
        aria-live="polite"
        accessibilityLiveRegion="polite"
        style={visuallyHidden}
      >
        {announcement}
      </Text>

      <Sheet
        visible={phase.kind === 'looking' || phase.kind === 'outcome'}
        title={sheetTitle}
        closeLabel={t('escaner.resultClose')}
        onClose={closeResult}
      >
        {phase.kind === 'looking' ? <LoadingIndicator label={t('agregar.searching')} /> : null}
        {phase.kind === 'outcome' ? renderOutcome(phase.outcome) : null}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  overlay: { flex: 1, justifyContent: 'space-between' },
  top: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: spacing['screen-margin'],
    paddingTop: spacing['3'],
  },
  middle: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing['4'],
    paddingHorizontal: spacing['screen-margin'],
  },
  guide: {
    width: '85%',
    maxWidth: 360,
    aspectRatio: 2.2,
    borderWidth: 3,
    borderRadius: rounded.card,
  },
  pill: {
    paddingHorizontal: spacing['4'],
    paddingVertical: spacing['2'],
    borderRadius: rounded.card,
    maxWidth: '100%',
  },
  panel: {
    width: '100%',
    maxWidth: spacing['column-max'],
    padding: spacing['5'],
    borderRadius: rounded.card,
    gap: spacing['3'],
  },
  bottom: {
    gap: spacing['3'],
    paddingHorizontal: spacing['screen-margin'],
    paddingBottom: spacing['5'],
    width: '100%',
    maxWidth: spacing['column-max'] + 2 * spacing['screen-margin'],
    alignSelf: 'center',
  },
});
