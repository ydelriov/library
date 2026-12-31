import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, View } from 'react-native';

import { lookupIsbn, searchCatalog, type CatalogLookup, type CatalogSearch } from '@/data/catalog/catalog';
import { useLibrary } from '@/data/hooks/use-library';
import { useReadUserBook } from '@/data/hooks/use-user-book';
import { useSignOut } from '@/data/hooks/use-sign-out';
import { useSignInAgain } from '@/data/hooks/use-sync-status';
import type { CatalogBook, CatalogSearchResult } from '@/domain/catalog';
import { bookIdFromIsbn13 } from '@/domain/ids';
import { normalizeIsbn } from '@/domain/isbn';
import type { ReadingStatus } from '@/domain/reading-status';
import { appError, err, type AppErrorCode, type Result } from '@/domain/result';
import { visuallyHidden } from '@/ui/accessibility';
import { BookRow, BookRowList } from '@/ui/BookRow';
import { Button } from '@/ui/Button';
import { NoticeBanner } from '@/ui/NoticeBanner';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { TextLink } from '@/ui/TextLink';
import { spacing } from '@/ui/tokens';

import { BookResult } from './BookResult';
import { ResultSkeleton } from './ResultSkeleton';
import { SaveToLibrary } from './SaveToLibrary';
import { classifySearch } from './search-input';

/** The results of a search by text, kept to go back to them after choosing one. */
interface Found {
  query: string;
  results: CatalogSearchResult[];
}

/** What a failed attempt was, so «Reintentar» repeats it. */
type Attempt = { kind: 'field' } | { kind: 'pick'; result: CatalogSearchResult; from: Found };

type SearchState =
  | { status: 'idle' }
  | { status: 'loading'; request: number }
  | { status: 'book'; book: CatalogBook; from: Found | null }
  | { status: 'results'; found: Found }
  | { status: 'failed'; code: AppErrorCode; isbn13: string | null; attempt: Attempt };

// Digits first, but an ISBN-10 may end in X: iOS «numbers and punctuation» reaches it through the
// letters key; Android's numeric keypad has no letters, so it gets a plain keyboard without
// suggestions; the web keeps the normal keyboard.
const ISBN_KEYBOARD =
  Platform.OS === 'ios' ? 'numbers-and-punctuation' : Platform.OS === 'android' ? 'visible-password' : 'default';

/** Remote loading shows the Esqueleto only past this wait (EXPERIENCE.md § Esqueleto). */
const SKELETON_DELAY_MS = 300;

/** The Buscador searches once the Reader stops writing for this long (EXPERIENCE.md § Buscador). */
export const SEARCH_DEBOUNCE_MS = 300;

/** Never throws: an unexpected failure is `catalog_unknown`, so the loading state always ends. */
async function safeLookup(
  isbn13: string,
  trigger: 'typed' | 'search',
  signal: AbortSignal,
): Promise<Result<CatalogLookup>> {
  try {
    return await lookupIsbn(isbn13, { trigger, signal });
  } catch (cause) {
    return err(appError('catalog_unknown', cause));
  }
}

/** Never throws: an unexpected failure is `catalog_unknown`. */
async function safeSearch(query: string, signal: AbortSignal): Promise<Result<CatalogSearch>> {
  try {
    return await searchCatalog(query, { signal });
  } catch (cause) {
    return err(appError(signal.aborted ? 'catalog_aborted' : 'catalog_unknown', cause));
  }
}

/** The Libro's id in the Catálogo: its own (from the Catálogo) or the one its ISBN gives (AD-4). */
function resultBookId(result: CatalogSearchResult): string | null {
  return result.bookId ?? (result.isbn13 ? bookIdFromIsbn13(result.isbn13) : null);
}

/** A result of the Catálogo as the Libro to save (it already has its id). */
function catalogBookOf(result: CatalogSearchResult, bookId: string): CatalogBook {
  return {
    id: bookId,
    isbn13: result.isbn13,
    title: result.title,
    subtitle: result.subtitle,
    authors: result.authors,
    publisher: result.publisher,
    publishedYear: result.publishedYear,
    pageCount: result.pageCount,
    coverUrl: result.coverUrl,
    language: result.language,
  };
}

export interface BookSearchProps {
  /** Called once the Libro found is saved in the Biblioteca. */
  onSaved: () => void;
  /**
   * «Crearlo a mano» (Historia 2.9): «Crear Libro» with the ISBN that was not
   * found, or with the text searched as the title.
   */
  onCreate: (prefill: { isbn?: string; title?: string }) => void;
  /** Opens the Ficha of a Libro already in the Biblioteca. */
  onOpenBook: (bookId: string) => void;
  /**
   * «Escribir ISBN» (from the Escáner): the field takes the focus with the ISBN keyboard (digits,
   * capital X). Otherwise the normal text keyboard.
   */
  isbnMode?: boolean;
}

/**
 * The Buscador of Agregar (Historia 2.11; the ISBN field of Historia 2.2 before): one field for a
 * title, an author or an ISBN. It searches once the Reader stops writing for 300 ms, or at once with
 * Enter or «Buscar»; only the answer to the latest search is shown (older ones are cancelled or
 * dropped). A valid ISBN is looked up as in Historia 2.2: the Libro, the Selector de Estado and
 * «Guardar». Any other text (2 characters or more) searches the Catálogo, Google Books and Open
 * Library at once: Filas de libro, with the Chip de Estado of those already in the Biblioteca
 * (touching one opens its Ficha); touching another one shows it ready to save (an external one is
 * first looked up by ISBN, which keeps it in the Catálogo). The number of results is announced.
 * Nothing found: «No encontramos nada con "…".» and «Crearlo a mano» with the text as the title. No
 * connection or an error: an Aviso with «Reintentar».
 */
export function BookSearch({ onSaved, onCreate, onOpenBook, isbnMode = false }: BookSearchProps) {
  const { t } = useTranslation();
  const readUserBook = useReadUserBook();
  // Changes with every answer, so the same count said twice is announced again.
  const [answers, setAnswers] = useState(0);
  const [value, setValue] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [state, setState] = useState<SearchState>({ status: 'idle' });
  // The search whose wait passed SKELETON_DELAY_MS.
  const [skeletonFor, setSkeletonFor] = useState<number | null>(null);
  // Only the answer to the latest search is shown; older ones are dropped (and cancelled).
  const latest = useRef(0);
  const inFlight = useRef<AbortController | null>(null);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadingRequest = state.status === 'loading' ? state.request : null;
  useEffect(() => {
    if (loadingRequest === null) return;
    const timer = setTimeout(() => setSkeletonFor(loadingRequest), SKELETON_DELAY_MS);
    return () => clearTimeout(timer);
  }, [loadingRequest]);

  /** Forgets any pending or running search: its answer will have nowhere to go. */
  const cancel = useCallback(() => {
    latest.current += 1;
    inFlight.current?.abort();
    inFlight.current = null;
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = null;
  }, []);

  // Leaving Agregar: a pending answer has nowhere to go.
  useEffect(() => cancel, [cancel]);

  /** Starts a search: the older ones are cancelled. Returns its number and its AbortSignal. */
  const begin = useCallback(() => {
    cancel();
    const request = latest.current;
    const controller = new AbortController();
    inFlight.current = controller;
    setState({ status: 'loading', request });
    return { request, signal: controller.signal };
  }, [cancel]);

  const runIsbn = useCallback(
    async (isbn13: string) => {
      const { request, signal } = begin();
      const result = await safeLookup(isbn13, 'typed', signal);
      if (request !== latest.current) return;
      inFlight.current = null;
      if (result.ok) setState({ status: 'book', book: result.value.book, from: null });
      else setState({ status: 'failed', code: result.error.code, isbn13, attempt: { kind: 'field' } });
    },
    [begin],
  );

  const runText = useCallback(
    async (query: string) => {
      const { request, signal } = begin();
      const result = await safeSearch(query, signal);
      if (request !== latest.current) return;
      inFlight.current = null;
      if (result.ok) {
        setAnswers((count) => count + 1);
        setState({ status: 'results', found: { query, results: result.value.results } });
      } else if (result.error.code !== 'catalog_aborted') {
        setState({ status: 'failed', code: result.error.code, isbn13: null, attempt: { kind: 'field' } });
      }
    },
    [begin],
  );

  /** Searches what the field says, now (Enter, «Buscar», «Reintentar»). */
  const submit = useCallback(() => {
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = null;
    if (state.status === 'loading') return;
    const input = classifySearch(value);
    switch (input.kind) {
      case 'empty':
        setFieldError(t('agregar.searchRequired'));
        return;
      case 'short':
        setFieldError(t('agregar.searchShort'));
        return;
      case 'invalid_isbn':
        // Checked here: an invalid ISBN never reaches the network.
        setFieldError(t('errors.catalog_invalid_isbn'));
        return;
      case 'isbn':
        setFieldError(null);
        void runIsbn(input.isbn13);
        return;
      case 'text':
        setFieldError(null);
        void runText(input.query);
    }
  }, [runIsbn, runText, state.status, t, value]);

  /**
   * A result touched: its Ficha when it is in the Biblioteca; otherwise the Libro ready to save. The
   * Biblioteca may not be loaded yet (no Chip shown): the Reader's row is read again first, so a
   * Libro already there is never offered to save.
   */
  const pick = useCallback(
    async (result: CatalogSearchResult, from: Found, libraryStatus: ReadingStatus | null) => {
      const bookId = resultBookId(result);
      if (!bookId) return;
      if (libraryStatus) {
        onOpenBook(bookId);
        return;
      }
      const { request, signal } = begin();
      let row: Awaited<ReturnType<typeof readUserBook>> | null = null;
      try {
        row = await readUserBook(bookId);
      } catch {
        // Unknown: the Selector de Estado reads it again before «Guardar».
      }
      if (request !== latest.current) return;
      if (row?.ok && row.value && !row.value.deletedAt) {
        setState({ status: 'idle' });
        onOpenBook(bookId);
        return;
      }
      if (result.source === 'catalog' && result.bookId) {
        inFlight.current = null;
        setState({ status: 'book', book: catalogBookOf(result, result.bookId), from });
        return;
      }
      if (!result.isbn13) return;
      // External: looked up by ISBN (Historia 2.2), which keeps it in the Catálogo.
      const lookup = await safeLookup(result.isbn13, 'search', signal);
      if (request !== latest.current) return;
      inFlight.current = null;
      if (lookup.ok) setState({ status: 'book', book: lookup.value.book, from });
      else {
        setState({
          status: 'failed',
          code: lookup.error.code,
          isbn13: result.isbn13,
          attempt: { kind: 'pick', result, from },
        });
      }
    },
    [begin, onOpenBook, readUserBook],
  );

  const retry = useCallback(() => {
    if (state.status === 'failed' && state.attempt.kind === 'pick') {
      void pick(state.attempt.result, state.attempt.from, null);
      return;
    }
    // The field as it is now (the Reader may have corrected it); emptied or too short: nothing to
    // search again.
    const kind = classifySearch(value).kind;
    if (kind === 'empty' || kind === 'short') {
      cancel();
      setState({ status: 'idle' });
      return;
    }
    submit();
  }, [cancel, pick, state, submit, value]);

  // «Volver a entrar»: the app's sign-out flow (Historia 2.6); the session guard (app/_layout.tsx)
  // then takes the Reader to the sign-in screen.
  const signInAgain = useSignInAgain();
  // Busy while any sign-out step runs (counting, signing out, or the Hoja asking).
  const signingOut = useSignOut().state.phase !== 'idle';

  const onChangeText = useCallback(
    (text: string) => {
      setValue(text);
      // The error goes away while the Reader corrects; it is checked again after a pause, on leaving
      // or on sending.
      setFieldError(null);
      // What is on screen belongs to what was searched, not to what is being written.
      cancel();
      setState({ status: 'idle' });
      const input = classifySearch(text);
      if (input.kind === 'isbn' || input.kind === 'text' || (input.kind === 'invalid_isbn' && input.complete)) {
        debounce.current = setTimeout(() => {
          debounce.current = null;
          if (input.kind === 'isbn') void runIsbn(input.isbn13);
          else if (input.kind === 'text') void runText(input.query);
          else setFieldError(t('errors.catalog_invalid_isbn'));
        }, SEARCH_DEBOUNCE_MS);
      }
    },
    [cancel, runIsbn, runText, t],
  );

  const onBlur = useCallback(() => {
    if (classifySearch(value).kind === 'invalid_isbn') setFieldError(t('errors.catalog_invalid_isbn'));
  }, [t, value]);

  const short = classifySearch(value).kind === 'short';
  const loading = state.status === 'loading';
  const noResults = state.status === 'results' && state.found.results.length === 0;
  const failedPick = state.status === 'failed' && state.attempt.kind === 'pick' ? state.attempt.from : null;
  // Not found by ISBN when written (offer to create it); when chosen from the results, the Libro
  // could not be loaded.
  const notFound = state.status === 'failed' && state.code === 'catalog_not_found' && !failedPick;
  const announcement =
    state.status === 'book'
      ? t('agregar.found', { title: state.book.title })
      : // Nothing found is said by its Aviso en línea (a polite region of its own).
        state.status === 'results' && !noResults
        ? t('agregar.resultsAnnounce', { count: state.found.results.length, query: state.found.query })
        : '';

  return (
    <View style={styles.container}>
      <TextField
        id="book-search"
        label={t('agregar.searchLabel')}
        autoFocus={isbnMode}
        help={short ? t('agregar.searchShort') : t('agregar.searchHelp')}
        value={value}
        onChangeText={onChangeText}
        onBlur={onBlur}
        onSubmit={submit}
        error={fieldError}
        placeholder={t('agregar.searchPlaceholder')}
        keyboardType={isbnMode ? ISBN_KEYBOARD : 'default'}
        autoCapitalize={isbnMode ? 'characters' : 'sentences'}
        autoComplete="off"
        autoCorrect={false}
        returnKeyType="search"
        clearLabel={t('agregar.searchClear')}
      />
      <Button
        label={t('agregar.search')}
        hint={t('agregar.searchHint')}
        // One primary button per screen: with a Libro shown, «Guardar» is the primary one; nothing
        // found, «Crearlo a mano».
        variant={state.status === 'book' || notFound || noResults ? 'secondary' : 'primary'}
        align="stretch"
        loading={loading}
        loadingLabel={t('agregar.searching')}
        onPress={submit}
      />

      <Text
        key={answers}
        role="status"
        aria-live="polite"
        accessibilityLiveRegion="polite"
        style={visuallyHidden}
      >
        {announcement}
      </Text>

      {loadingRequest !== null && skeletonFor === loadingRequest ? <ResultSkeleton /> : null}

      {state.status === 'book' ? (
        <View style={styles.result}>
          {state.from ? (
            <TextLink
              role="button"
              label={t('agregar.backToResults')}
              hint={t('agregar.backToResultsHint')}
              onPress={() => {
                const { from } = state;
                if (from) setState({ status: 'results', found: from });
              }}
            />
          ) : null}
          <BookResult book={state.book} />
          <SaveToLibrary key={state.book.id} book={state.book} onSaved={onSaved} />
        </View>
      ) : null}

      {state.status === 'results' && !noResults ? (
        <SearchResults found={state.found} onPick={(result, status) => void pick(result, state.found, status)} />
      ) : null}

      {state.status === 'results' && noResults ? (
        <View style={styles.result}>
          <NoticeBanner icon text={t('agregar.noResults', { query: state.found.query })} />
          <Button
            label={t('agregar.createManually')}
            hint={t('agregar.noResultsCreateHint')}
            onPress={() => onCreate({ title: state.found.query })}
          />
        </View>
      ) : null}

      {notFound ? (
        <View style={styles.result}>
          <NoticeBanner icon text={t('agregar.notFoundCreate')} />
          <Button
            label={t('agregar.createManually')}
            hint={t('agregar.createManuallyHint')}
            onPress={() => onCreate({ isbn: state.isbn13 ?? normalizeIsbn(value) ?? value })}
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

      {state.status === 'failed' && !notFound && state.code !== 'catalog_session' ? (
        <NoticeBanner
          icon
          tone={state.code === 'catalog_network' ? 'ink' : 'error'}
          text={
            failedPick && state.code === 'catalog_not_found' ? t('agregar.pickNotFound') : t(`errors.${state.code}`)
          }
          action={{ label: t('agregar.retry'), hint: t('agregar.retryHint'), onPress: retry }}
        />
      ) : null}

      {failedPick ? (
        <TextLink
          role="button"
          label={t('agregar.backToResults')}
          hint={t('agregar.backToResultsHint')}
          onPress={() => setState({ status: 'results', found: failedPick })}
        />
      ) : null}
    </View>
  );
}

interface SearchResultsProps {
  found: Found;
  onPick: (result: CatalogSearchResult, libraryStatus: ReadingStatus | null) => void;
}

/**
 * The results as Filas de libro. Those already in the Biblioteca (a live row of `user_books` with
 * the same Libro id) show their Chip de Estado. Mounted only with results: the Biblioteca is read
 * only then.
 */
function SearchResults({ found, onPick }: SearchResultsProps) {
  const { t } = useTranslation();
  const library = useLibrary();
  const statuses = useMemo(
    () =>
      new Map<string, ReadingStatus>(
        library.status === 'ready' ? library.value.map((entry) => [entry.userBook.bookId, entry.userBook.status]) : [],
      ),
    [library],
  );
  return (
    <BookRowList label={t('agregar.resultsLabel')} resetKey={found.query} style={styles.list}>
      {found.results.map((result, index) => {
        const bookId = resultBookId(result);
        const status = bookId ? (statuses.get(bookId) ?? null) : null;
        const statusLabel = status ? t(`status.${status}`) : undefined;
        const author = result.authors.join(', ');
        const meta = [author, result.publishedYear ? String(result.publishedYear) : ''].filter(Boolean).join(' · ');
        const label = status
          ? author
            ? t('agregar.resultRowInLibrary', { title: result.title, author, status: statusLabel })
            : t('agregar.resultRowInLibraryNoAuthor', { title: result.title, status: statusLabel })
          : author
            ? t('agregar.resultRow', { title: result.title, author })
            : t('agregar.resultRowNoAuthor', { title: result.title });
        return (
          <BookRow
            key={`${result.source}-${bookId ?? result.isbn13 ?? ''}-${index}`}
            title={result.title}
            meta={meta || null}
            author={result.authors[0] ?? null}
            coverUrl={result.coverUrl}
            language={result.language}
            status={status}
            statusLabel={statusLabel}
            accessibilityLabel={label}
            onPress={() => onPick(result, status)}
            openHint={status ? t('ficha.openHint') : t('agregar.resultOpenHint')}
          />
        );
      })}
    </BookRowList>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing['4'] },
  result: { gap: spacing['3'] },
  list: { gap: spacing['2'] },
});
