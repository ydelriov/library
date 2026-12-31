import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, View } from 'react-native';

import { lookupIsbn, type CatalogLookup } from '@/data/catalog/catalog';
import { useSignOut } from '@/data/hooks/use-sign-out';
import { useSignInAgain } from '@/data/hooks/use-sync-status';
import { normalizeIsbn } from '@/domain/isbn';
import { appError, err, type AppErrorCode, type Result } from '@/domain/result';
import { visuallyHidden } from '@/ui/accessibility';
import { Button } from '@/ui/Button';
import { NoticeBanner } from '@/ui/NoticeBanner';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { spacing } from '@/ui/tokens';

import { BookResult } from './BookResult';
import { ResultSkeleton } from './ResultSkeleton';
import { SaveToLibrary } from './SaveToLibrary';

type LookupState =
  | { status: 'idle' }
  | { status: 'loading'; request: number }
  | { status: 'found'; lookup: CatalogLookup }
  | { status: 'failed'; code: AppErrorCode; isbn13: string | null };

/** Remote loading shows the Esqueleto only past this wait (EXPERIENCE.md § Esqueleto). */
const SKELETON_DELAY_MS = 300;

// Digits first, but an ISBN-10 may end in X: iOS «numbers and punctuation» reaches it through the
// letters key; Android's numeric keypad has no letters, so it gets a plain keyboard without
// suggestions; the web keeps the normal keyboard (no numeric inputMode).
const KEYBOARD = Platform.OS === 'ios' ? 'numbers-and-punctuation' : Platform.OS === 'android' ? 'visible-password' : 'default';

/** Never throws: an unexpected failure is `catalog_unknown`, so the loading state always ends. */
async function safeLookup(raw: string): Promise<Result<CatalogLookup>> {
  try {
    return await lookupIsbn(raw);
  } catch (cause) {
    return err(appError('catalog_unknown', cause));
  }
}

export interface IsbnLookupProps {
  /** Called once the Libro found is saved in the Biblioteca. */
  onSaved: () => void;
  /** «Créalo a mano» (Historia 2.9): opens «Crear Libro» with the ISBN that was not found. */
  onCreate: (isbn: string) => void;
}

/**
 * Agregar → ISBN escrito (Historia 2.2): a field for the ISBN (Enter looks it up), then the Libro
 * with its Portada, the Selector de Estado and «Guardar» (Historia 2.3), or what happened: invalid
 * ISBN (said in the field, without calling the network), not found (with «Créalo a mano», which
 * opens «Crear Libro» with the ISBN filled, Historia 2.9), no connection or an error, both with
 * «Reintentar».
 */
export function IsbnLookup({ onSaved, onCreate }: IsbnLookupProps) {
  const { t } = useTranslation();
  const [value, setValue] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [state, setState] = useState<LookupState>({ status: 'idle' });
  // The lookup whose wait passed SKELETON_DELAY_MS.
  const [skeletonFor, setSkeletonFor] = useState<number | null>(null);
  // Only the answer to the latest lookup is shown; older ones are dropped.
  const latest = useRef(0);

  const loadingRequest = state.status === 'loading' ? state.request : null;
  useEffect(() => {
    if (loadingRequest === null) return;
    const timer = setTimeout(() => setSkeletonFor(loadingRequest), SKELETON_DELAY_MS);
    return () => clearTimeout(timer);
  }, [loadingRequest]);

  useEffect(
    () => () => {
      // Leaving Agregar: a pending answer has nowhere to go.
      latest.current += 1;
    },
    [],
  );

  const invalidMessage = useCallback(
    (raw: string) => (raw.trim() ? t('errors.catalog_invalid_isbn') : t('agregar.isbnRequired')),
    [t],
  );

  const run = useCallback(
    async (raw: string) => {
      const request = ++latest.current;
      setState({ status: 'loading', request });
      const result = await safeLookup(raw);
      if (request !== latest.current) return;
      const isbn13 = normalizeIsbn(raw);
      if (result.ok) {
        setState({ status: 'found', lookup: result.value });
      } else if (result.error.code === 'catalog_invalid_isbn') {
        setFieldError(invalidMessage(raw));
        setState({ status: 'idle' });
      } else {
        setState({ status: 'failed', code: result.error.code, isbn13 });
      }
    },
    [invalidMessage],
  );

  const submit = useCallback(() => {
    if (state.status === 'loading') return;
    const isbn13 = normalizeIsbn(value);
    if (!isbn13) {
      // Checked here: an invalid ISBN never reaches the network.
      setFieldError(invalidMessage(value));
      return;
    }
    setFieldError(null);
    void run(value);
  }, [invalidMessage, run, state.status, value]);

  // «Reintentar» looks up what the field says now (the Reader may have corrected it).
  const retry = submit;

  // «Volver a entrar»: the app's sign-out flow (Historia 2.6); the session guard (app/_layout.tsx)
  // then takes the Reader to the sign-in screen.
  const signInAgain = useSignInAgain();
  // Busy while any sign-out step runs (counting, signing out, or the Hoja asking).
  const signingOut = useSignOut().state.phase !== 'idle';

  const onChangeText = useCallback((text: string) => {
    setValue(text);
    // The error goes away while the Reader corrects; it is checked again on leaving or sending.
    setFieldError(null);
    // A result or notice belongs to the number that was looked up, not to the one being typed.
    setState((current) => (current.status === 'loading' ? current : { status: 'idle' }));
  }, []);

  const onBlur = useCallback(() => {
    if (value.trim() && !normalizeIsbn(value)) setFieldError(t('errors.catalog_invalid_isbn'));
  }, [t, value]);

  const loading = state.status === 'loading';
  return (
    <View style={styles.container}>
      <TextField
        id="isbn"
        label={t('agregar.isbnLabel')}
        help={t('agregar.isbnHelp')}
        value={value}
        onChangeText={onChangeText}
        onBlur={onBlur}
        onSubmit={submit}
        error={fieldError}
        placeholder={t('agregar.isbnPlaceholder')}
        keyboardType={KEYBOARD}
        autoCapitalize="characters"
        autoComplete="off"
        autoCorrect={false}
        returnKeyType="search"
      />
      <Button
        label={t('agregar.search')}
        hint={t('agregar.searchHint')}
        // One primary button per screen: with a Libro found, «Guardar» is the primary one; not
        // found, «Créalo a mano».
        variant={state.status === 'found' || (state.status === 'failed' && state.code === 'catalog_not_found') ? 'secondary' : 'primary'}
        align="stretch"
        loading={loading}
        loadingLabel={t('agregar.searching')}
        onPress={submit}
      />

      {loadingRequest !== null && skeletonFor === loadingRequest ? <ResultSkeleton /> : null}

      {state.status === 'found' ? (
        <View style={styles.result}>
          <Text role="status" aria-live="polite" accessibilityLiveRegion="polite" style={visuallyHidden}>
            {t('agregar.found', { title: state.lookup.book.title })}
          </Text>
          <BookResult book={state.lookup.book} />
          <SaveToLibrary key={state.lookup.book.id} book={state.lookup.book} onSaved={onSaved} />
        </View>
      ) : null}

      {state.status === 'failed' && state.code === 'catalog_not_found' ? (
        <View style={styles.result}>
          <NoticeBanner icon text={t('agregar.notFoundCreate')} />
          <Button
            label={t('agregar.createManually')}
            hint={t('agregar.createManuallyHint')}
            onPress={() => onCreate(state.isbn13 ?? value)}
          />
        </View>
      ) : null}

      {state.status === 'failed' && state.code === 'catalog_session' ? (
        <View style={styles.result}>
          <NoticeBanner icon text={t('errors.catalog_session')} />
          <Button
            variant="secondary"
            label={t('agregar.signIn')}
            hint={t('agregar.signInHint')}
            loading={signingOut}
            loadingLabel={t('agregar.signingIn')}
            onPress={() => void signInAgain()}
          />
        </View>
      ) : null}

      {state.status === 'failed' && state.code !== 'catalog_not_found' && state.code !== 'catalog_session' ? (
        <NoticeBanner
          icon
          tone={state.code === 'catalog_network' ? 'ink' : 'error'}
          text={t(`errors.${state.code}`)}
          action={{ label: t('agregar.retry'), hint: t('agregar.retryHint'), onPress: retry }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing['4'] },
  result: { gap: spacing['3'] },
});
