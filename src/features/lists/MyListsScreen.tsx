import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { useOnline } from '@/data/hooks/use-connectivity';
import { useDatabaseState } from '@/data/hooks/use-database-mode';
import { useCreateList, useDeleteList, useLists, useRenameList } from '@/data/hooks/use-lists';
import { useInitialPull } from '@/data/hooks/use-sync-status';
import type { ListItem } from '@/domain/list';
import type { AppErrorCode } from '@/domain/result';
import { headingProps } from '@/ui/accessibility';
import { Button } from '@/ui/Button';
import { EmptyState } from '@/ui/EmptyState';
import { IconButton } from '@/ui/IconButton';
import { LoadingIndicator } from '@/ui/LoadingIndicator';
import { NoticeBanner } from '@/ui/NoticeBanner';
import { OverflowMenu } from '@/ui/OverflowMenu';
import { Text } from '@/ui/Text';
import { useColors } from '@/ui/theme';
import { showToast, useToastScope } from '@/ui/Toast';
import { rounded, spacing } from '@/ui/tokens';

import { DeleteListSheet } from './DeleteListSheet';
import { ListNameSheet } from './ListNameSheet';

export interface MyListsScreenProps {
  /** «Volver»: Mis Listas belongs to the Biblioteca. */
  onBack: () => void;
  /**
   * A request to open «Crear una Lista» (the Biblioteca's row when there are no Listas): each new
   * value opens it once; null or undefined, nothing.
   */
  createRequest?: string | null;
}

/** The scope of this screen's Toasts. */
const TOAST_SCOPE = 'mis-listas';

/** Failures worth trying again as they are. */
const RETRIABLE: readonly AppErrorCode[] = ['db_write_failed', 'db_unavailable', 'sync_network', 'sync_unknown'];

type Failure = { code: AppErrorCode; retry: (() => void) | null };
type SheetState = { kind: 'create' } | { kind: 'rename'; list: ListItem['list'] } | { kind: 'delete'; list: ListItem['list'] };

/**
 * Mis Listas (Historia 3.2, EXPERIENCE.md § Mis Listas): the Reader's Listas by name, with «Crear
 * una Lista»; each Lista has a Menú «…» with «Renombrar» (the Hoja with the name, «Guardar») and
 * «Borrar» (an explicit confirmation: its Libros stay in the Biblioteca). Every write goes through
 * the write queue (works without connection) or, online only, `sync_push` at once; online only
 * without connection the actions are disabled with their reason. A Toast says what was done
 * (announced as a status). A Lista the server refused for its name (another of the Reader's phones
 * created one with the same name) says so, to be renamed. Opening a Lista and its count of Libros
 * come with Historia 3.4.
 */
export function MyListsScreen({ onBack, createRequest = null }: MyListsScreenProps) {
  const { t } = useTranslation();
  const colors = useColors();
  const lists = useLists();
  const initialPull = useInitialPull();
  const create = useCreateList();
  const rename = useRenameList();
  const remove = useDeleteList();
  const database = useDatabaseState();
  const online = useOnline();
  const offline = database.mode === 'online' && !online;
  const offlineId = `lists-offline-${useId().replace(/[^A-Za-z0-9_-]/g, '')}`;
  const offlineReason = offline ? t('biblioteca.offlineChange') : null;
  const [sheet, setSheet] = useState<SheetState | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const writing = useRef(false);
  // Each opening of a Hoja is a session: results of an earlier one change nothing on screen.
  const live = useRef({ mounted: true, session: 0 });
  useToastScope(TOAST_SCOPE);
  useEffect(() => {
    const state = live.current;
    state.mounted = true;
    return () => {
      state.mounted = false;
    };
  }, []);

  // «Crear una Lista» asked from the Biblioteca: opened once per request.
  const handled = useRef<string | null>(null);
  useEffect(() => {
    if (!createRequest || handled.current === createRequest || offline) return;
    handled.current = createRequest;
    live.current.session += 1;
    setFailure(null);
    setBusy(false);
    setSheet({ kind: 'create' });
  }, [createRequest, offline]);

  const open = (next: SheetState) => {
    if (offline) return;
    live.current.session += 1;
    setFailure(null);
    setBusy(false);
    setSheet(next);
  };

  const close = () => {
    // Never while a write is on its way: its result decides (like the delete confirmation).
    if (writing.current) return;
    live.current.session += 1;
    setSheet(null);
    setBusy(false);
    setFailure(null);
  };

  /** Runs one write of the open Hoja; a failure stays in it, with «Reintentar» when it may work. */
  async function write<T>(
    run: () => Promise<{ ok: true; value: T } | { ok: false; error: { code: AppErrorCode } }>,
    done: (value: T) => void,
    again: () => void,
  ) {
    if (writing.current) return;
    writing.current = true;
    const session = live.current.session;
    setBusy(true);
    setFailure(null);
    let result: Awaited<ReturnType<typeof run>>;
    try {
      result = await run();
    } catch {
      // A write that threw instead of answering: said like any local failure.
      result = { ok: false, error: { code: 'db_write_failed' } };
    } finally {
      writing.current = false;
    }
    if (!live.current.mounted || live.current.session !== session) return;
    setBusy(false);
    if (!result.ok) {
      const code = result.error.code;
      setFailure({ code, retry: RETRIABLE.includes(code) ? again : null });
      return;
    }
    close();
    done(result.value);
  }

  const saveName = (name: string) => {
    if (!sheet || sheet.kind === 'delete') return;
    if (sheet.kind === 'create') {
      void write(
        () => create(name),
        (list) => showToast(t('lists.created', { name: list.name }), list.name, { scope: TOAST_SCOPE }),
        () => saveName(name),
      );
      return;
    }
    const id = sheet.list.id;
    void write(
      () => rename(id, name),
      (outcome) => {
        if (outcome.change === 'renamed') showToast(t('lists.renamed', { name }), name, { scope: TOAST_SCOPE });
      },
      () => saveName(name),
    );
  };

  const confirmDelete = () => {
    if (!sheet || sheet.kind !== 'delete' || offline) return;
    const { id, name } = sheet.list;
    void write(
      () => remove(id),
      () => showToast(t('lists.deleted', { name }), name, { scope: TOAST_SCOPE }),
      confirmDelete,
    );
  };

  const items = lists.status === 'ready' ? lists.value.items : [];
  // A new device before its first download of Listas: never a false «Aún no tienes Listas».
  const waiting =
    lists.status === 'ready' && !lists.value.downloaded && items.length === 0 && initialPull.state !== 'failed';
  const others = items.map((item) => item.list);

  let body;
  if (lists.status === 'loading' || waiting) {
    body = <LoadingIndicator label={t('lists.loading')} />;
  } else if (lists.status === 'unavailable') {
    body = <NoticeBanner icon text={t('errors.db_unavailable')} />;
  } else if (lists.status === 'error') {
    body = (
      <NoticeBanner
        icon
        tone="error"
        text={t(`errors.${lists.code}`)}
        action={{ label: t('biblioteca.retry'), hint: t('biblioteca.retryHint'), onPress: lists.reload }}
      />
    );
  } else if (items.length === 0) {
    body = (
      <EmptyState
        title={t('lists.emptyTitle')}
        body={t('lists.emptyBody')}
        action={offline ? undefined : { label: t('lists.create'), hint: t('lists.createHint'), onPress: () => open({ kind: 'create' }) }}
      />
    );
  } else {
    body = (
      <>
        <Button
          variant="secondary"
          align="start"
          label={t('lists.create')}
          hint={t('lists.createHint')}
          disabled={offline}
          describedBy={offline ? offlineId : undefined}
          onPress={() => open({ kind: 'create' })}
        />
        <View role="list" aria-label={t('lists.listLabel')} style={styles.list}>
          {items.map(({ list, nameConflict, refused }) => (
            <View
              key={list.id}
              role="listitem"
              testID="list-row"
              style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              <View style={styles.rowText}>
                <Text variant="body-strong">{list.name}</Text>
                {nameConflict ? (
                  <Text variant="body-sm" color="error">
                    {t('lists.nameConflict')}
                  </Text>
                ) : refused ? (
                  <Text variant="body-sm" color="error">
                    {t('lists.refused')}
                  </Text>
                ) : null}
              </View>
              <OverflowMenu
                label={t('lists.moreOptions', { name: list.name })}
                title={list.name}
                closeLabel={t('lists.close')}
                items={[
                  {
                    key: 'rename',
                    label: t('lists.rename'),
                    disabled: offline,
                    describedBy: offline ? offlineId : undefined,
                    onPress: () => open({ kind: 'rename', list }),
                  },
                  {
                    key: 'delete',
                    label: t('lists.delete'),
                    icon: 'quitar',
                    destructive: true,
                    disabled: offline,
                    describedBy: offline ? offlineId : undefined,
                    onPress: () => open({ kind: 'delete', list }),
                  },
                ]}
              />
            </View>
          ))}
        </View>
      </>
    );
  }

  return (
    <>
      <View style={styles.header}>
        <IconButton icon="atras" label={t('ficha.back')} hint={t('ficha.backHint')} onPress={onBack} />
      </View>
      <Text variant="headline-lg" {...headingProps(1)}>
        {t('lists.title')}
      </Text>
      {offline ? <NoticeBanner icon text={t('biblioteca.offlineChange')} textId={offlineId} /> : null}
      {body}
      {/* Mounted only while open: each opening starts from the Lista as it is now. */}
      {sheet && sheet.kind !== 'delete' ? (
        <ListNameSheet
          mode={sheet.kind}
          list={sheet.kind === 'rename' ? sheet.list : null}
          others={others}
          busy={busy}
          failure={failure}
          offlineReason={offlineReason}
          onSave={saveName}
          onClose={close}
        />
      ) : null}
      {sheet && sheet.kind === 'delete' ? (
        <DeleteListSheet
          name={sheet.list.name}
          busy={busy}
          failure={failure}
          offlineReason={offlineReason}
          onConfirm={confirmDelete}
          onClose={close}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center' },
  list: { gap: spacing['3'] },
  row: {
    minHeight: spacing['target-min'],
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['2'],
    borderWidth: 1,
    borderRadius: rounded.card,
    paddingLeft: spacing['4'],
    paddingRight: spacing['1'],
    paddingVertical: spacing['2'],
  },
  rowText: { flex: 1, minWidth: 0, gap: spacing['1'] },
});
