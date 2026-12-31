import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, View } from 'react-native';

import { useOnline } from '@/data/hooks/use-connectivity';
import { useDatabaseState } from '@/data/hooks/use-database-mode';
import { useCreateBook } from '@/data/hooks/use-user-book';
import { pickCoverPhoto, type CoverPhotoSource } from '@/data/media/cover-photo';
import {
  EMPTY_DRAFT,
  parseAuthors,
  validateDraft,
  validateDraftField,
  type CommunityBookDraft,
  type DraftError,
  type DraftField,
} from '@/domain/community-book';
import { newBookId } from '@/domain/ids';
import { READING_STATUSES, type ReadingStatus } from '@/domain/reading-status';
import type { AppErrorCode } from '@/domain/result';
import { headingProps, visuallyHidden } from '@/ui/accessibility';
import { Button } from '@/ui/Button';
import { Cover } from '@/ui/Cover';
import { NoticeBanner } from '@/ui/NoticeBanner';
import { StatusSelector } from '@/ui/StatusSelector';
import { Text } from '@/ui/Text';
import { TextField } from '@/ui/TextField';
import { showToast } from '@/ui/Toast';
import { spacing } from '@/ui/tokens';

export interface CreateBookFormProps {
  /** What the Reader looked up (from «No encontramos este ISBN»): the ISBN field comes filled. */
  initialIsbn?: string | null;
  /** What the Reader searched (from «No encontramos nada con "…"», Historia 2.11): the title comes filled. */
  initialTitle?: string | null;
  /** Called once the Libro is created and saved (Agregar then closes to the tab it came from). */
  onSaved: () => void;
  /** «Volver a buscar»: back to the ISBN lookup. */
  onBack: () => void;
}

/** The Estado offered for a new Libro. */
const DEFAULT_STATUS: ReadingStatus = 'want';

/** Errors that a new try may fix (the rest need the Reader to change something). */
const RETRIABLE: readonly AppErrorCode[] = ['sync_network', 'sync_unknown', 'db_write_failed', 'db_unavailable'];

const ISBN_KEYBOARD =
  Platform.OS === 'ios' ? 'numbers-and-punctuation' : Platform.OS === 'android' ? 'visible-password' : 'default';

/**
 * «Crear Libro» (Historia 2.9, EXPERIENCE.md § Crear Libro a mano): Título and Autor (required),
 * Editorial, ISBN (filled when the Reader comes from «No encontramos este ISBN») and Páginas, an
 * optional cover photo (compressed to JPEG ≤ 1024 px), the Selector de Estado and an explicit
 * «Guardar». Every field has its visible label and is checked on leaving it and on sending, never
 * on every key. The Libro enters the Biblioteca at once (works without connection with a local
 * database); online only and without connection, «Guardar» is disabled with its reason. A browser
 * with a local database takes no photo without connection (it says why).
 */
export function CreateBookForm({ initialIsbn, initialTitle, onSaved, onBack }: CreateBookFormProps) {
  const { t } = useTranslation();
  const database = useDatabaseState();
  const online = useOnline();
  const create = useCreateBook();
  const [draft, setDraft] = useState<CommunityBookDraft>({
    ...EMPTY_DRAFT,
    isbn: initialIsbn ?? '',
    title: initialTitle ?? '',
  });
  const [errors, setErrors] = useState<Partial<Record<DraftField, DraftError>>>({});
  const [status, setStatus] = useState<ReadingStatus>(DEFAULT_STATUS);
  const [cover, setCover] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<AppErrorCode | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<AppErrorCode | null>(null);
  const [invalidSent, setInvalidSent] = useState(0);
  // The id of a Libro without ISBN, chosen once per form: trying again never creates a second one.
  const [draftId] = useState(newBookId);
  // A second press while saving does nothing (a ref: state would be stale within the same tick).
  const inFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const base = useId().replace(/[^A-Za-z0-9_-]/g, '');
  const reasonId = `create-reason-${base}`;
  const photoReasonId = `create-photo-reason-${base}`;

  const labels = useMemo(
    () => Object.fromEntries(READING_STATUSES.map((code) => [code, t(`status.${code}`)])) as Record<ReadingStatus, string>,
    [t],
  );

  // Online only and without connection: nothing can be saved. A locked tab writes nothing.
  const offline = database.mode === 'online' && !online;
  const unavailable = database.mode === 'locked' || database.mode === 'closed';
  const blocked = offline || unavailable;
  // A browser keeps no photo without connection (EXPERIENCE: web without connection, no photo).
  const photoOffline = Platform.OS === 'web' && !online;

  // Several authors in one field (commas or «y»): shown as they will be saved.
  const authors = parseAuthors(draft.author);

  const message = (field: DraftField) => {
    const code = errors[field];
    return code ? t(`crear.errors.${field}_${code}`) : null;
  };

  const change = (field: DraftField) => (text: string) => {
    setDraft((current) => ({ ...current, [field]: text }));
    // Checked again on leaving the field or on sending, never on every key.
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const blur = (field: DraftField) => () => {
    const code = validateDraftField(field, draft);
    // Leaving a required field empty says nothing yet (Tab through the form); sending does.
    setErrors((previous) => ({ ...previous, [field]: code === 'required' ? previous[field] : (code ?? undefined) }));
  };

  const choosePhoto = useCallback(async (source: CoverPhotoSource) => {
    setPhotoBusy(true);
    setPhotoError(null);
    const picked = await pickCoverPhoto(source);
    if (!mounted.current) return;
    setPhotoBusy(false);
    if (!picked.ok) {
      setPhotoError(picked.error.code);
      return;
    }
    if (picked.value) setCover(picked.value);
  }, []);

  const submit = useCallback(async () => {
    if (inFlight.current || blocked || photoBusy) return;
    const checked = validateDraft(draft);
    if (!checked.ok) {
      setErrors(checked.errors);
      setInvalidSent((count) => count + 1);
      return;
    }
    inFlight.current = true;
    setSaving(true);
    setError(null);
    const result = await create({ ...checked.value, id: draftId }, status, photoOffline ? null : cover);
    inFlight.current = false;
    if (!mounted.current) return;
    setSaving(false);
    if (!result.ok) {
      setError(result.error.code);
      return;
    }
    const label = labels[status];
    const text = result.value.coverFailed
      ? t('crear.coverNotUploaded', { status: label })
      : result.value.change === 'unchanged'
        ? t('agregar.alreadyIn', { status: label })
        : t('agregar.savedIn', { status: label });
    showToast(text, label);
    onSaved();
  }, [blocked, cover, create, draft, draftId, labels, onSaved, photoBusy, photoOffline, status, t]);

  const field = (name: DraftField, label: string, extra: Partial<Parameters<typeof TextField>[0]> = {}) => (
    <TextField
      id={`create-${name}-${base}`}
      label={label}
      value={draft[name]}
      onChangeText={change(name)}
      onBlur={blur(name)}
      error={message(name)}
      {...extra}
    />
  );

  return (
    <View style={styles.container}>
      <Text variant="title" {...headingProps(2)}>
        {t('crear.title')}
      </Text>
      <Text variant="body" color="inkSecondary">
        {t('crear.body')}
      </Text>
      {field('title', t('crear.titleLabel'), { autoCapitalize: 'sentences' })}
      {field('author', t('crear.authorLabel'), { help: t('crear.authorHelp'), autoCapitalize: 'words' })}
      {authors.length > 1 ? (
        <Text variant="meta" color="inkSecondary">
          {t('crear.authorsParsed', { names: authors.join(' · ') })}
        </Text>
      ) : null}
      {field('publisher', t('crear.publisherLabel'), { autoCapitalize: 'words' })}
      {field('isbn', t('crear.isbnLabel'), {
        help: t('crear.isbnHelp'),
        keyboardType: ISBN_KEYBOARD,
        autoCapitalize: 'characters',
        autoComplete: 'off',
        autoCorrect: false,
      })}
      {field('pages', t('crear.pagesLabel'), { keyboardType: 'number-pad', inputMode: 'numeric', autoCorrect: false })}

      <View style={styles.photo}>
        <Text variant="meta" weight="600">
          {t('crear.coverLabel')}
        </Text>
        <View style={styles.photoRow}>
          <Cover
            uri={cover && !photoOffline ? cover : null}
            title={draft.title.trim() || t('crear.title')}
            author={draft.author.trim() || null}
          />
          <View style={styles.photoActions}>
            {!cover || photoOffline ? (
              <Text variant="meta" color="inkSecondary">
                {t('crear.coverNone')}
              </Text>
            ) : null}
            <Button
              variant="secondary"
              align="start"
              label={t('crear.pickPhoto')}
              hint={t('crear.pickPhotoHint')}
              loading={photoBusy}
              loadingLabel={t('crear.preparingPhoto')}
              disabled={photoOffline || blocked}
              describedBy={photoOffline ? photoReasonId : blocked ? reasonId : undefined}
              onPress={() => void choosePhoto('library')}
            />
            {Platform.OS !== 'web' ? (
              <Button
                variant="secondary"
                align="start"
                label={t('crear.takePhoto')}
                hint={t('crear.takePhotoHint')}
                disabled={photoBusy || blocked}
                describedBy={blocked ? reasonId : undefined}
                onPress={() => void choosePhoto('camera')}
              />
            ) : null}
            {cover && !photoOffline ? (
              <Button
                variant="secondary"
                align="start"
                label={t('crear.removePhoto')}
                hint={t('crear.removePhotoHint')}
                onPress={() => setCover(null)}
              />
            ) : null}
          </View>
        </View>
        {photoOffline ? <NoticeBanner icon text={t('crear.photoOffline')} textId={photoReasonId} /> : null}
        {photoError ? <NoticeBanner icon tone="error" text={t(`errors.${photoError}`)} /> : null}
      </View>

      <StatusSelector label={t('agregar.statusLabel')} labels={labels} value={status} onChange={setStatus} />
      {offline ? <NoticeBanner icon text={t('agregar.offlineSave')} textId={reasonId} /> : null}
      {unavailable ? <NoticeBanner icon text={t('errors.db_unavailable')} textId={reasonId} /> : null}
      {invalidSent > 0 && Object.values(errors).some(Boolean) ? (
        <Text key={invalidSent} role="alert" aria-live="assertive" accessibilityLiveRegion="assertive" style={visuallyHidden}>
          {t('crear.fixErrors')}
        </Text>
      ) : null}
      <Button
        label={t('crear.save')}
        hint={t('crear.saveHint')}
        loading={saving}
        loadingLabel={t('crear.saving')}
        // Not while the photo is being prepared: it would be saved without it.
        disabled={blocked || photoBusy}
        describedBy={blocked ? reasonId : undefined}
        onPress={() => void submit()}
      />
      {error && !offline ? (
        <NoticeBanner
          icon
          tone="error"
          text={t(`errors.${error}`)}
          action={
            RETRIABLE.includes(error)
              ? { label: t('agregar.retry'), hint: t('crear.retrySaveHint'), onPress: () => void submit() }
              : undefined
          }
        />
      ) : null}
      <Button variant="secondary" label={t('crear.back')} hint={t('crear.backHint')} onPress={onBack} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing['4'] },
  photo: { gap: spacing['2'] },
  photoRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing['4'], flexWrap: 'wrap' },
  photoActions: { flex: 1, minWidth: 160, gap: spacing['2'] },
});
