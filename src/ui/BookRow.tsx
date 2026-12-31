import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';

import type { ReadingStatus } from '@/domain/reading-status';

import { Cover } from './Cover';
import { StatusChip } from './StatusChip';
import { Text } from './Text';
import { useColors } from './theme';
import { rounded, spacing } from './tokens';

export interface BookRowProps {
  title: string;
  /** Authors (and year) as one line («Piedad Bonnett · 2013»), or null. */
  meta: string | null;
  /** First author, for the cover. */
  author: string | null;
  coverUrl: string | null;
  /** BCP 47 language of the title, or null. */
  language: string | null;
  status: ReadingStatus;
  statusLabel: string;
}

/**
 * Fila de libro (`book-row`, DESIGN.md § Components): `surface` with a border and 24 corners,
 * padding 10/12, mini Portada, title in Literata (up to 3 lines; unlimited from 150 % of the font
 * size), authors · year, and the Chip de Estado on the right (under the authors from 150 %).
 * Opening the Ficha and «Cambiar Estado» come with Historias 2.7 and 2.8.
 */
export function BookRow({ title, meta, author, coverUrl, language, status, statusLabel }: BookRowProps) {
  const colors = useColors();
  const large = useWindowDimensions().fontScale >= 1.5;
  const lang =
    language === null ? {} : Platform.OS === 'web' ? { lang: language } : { accessibilityLanguage: language };
  return (
    <View
      role="listitem"
      style={[styles.row, { backgroundColor: colors.surface, borderColor: colors.border }]}
    >
      <Cover uri={coverUrl} title={title} author={author} size="mini" />
      <View style={[styles.body, large ? styles.stacked : null]}>
        <View style={[styles.text, large ? null : styles.grow]}>
          <Text variant="book-title-sm" numberOfLines={large ? undefined : 3} {...lang}>
            {title}
          </Text>
          {meta ? (
            <Text variant="meta" color="inkSecondary">
              {meta}
            </Text>
          ) : null}
        </View>
        <StatusChip status={status} label={statusLabel} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['3'],
    paddingVertical: 10,
    paddingHorizontal: spacing['3'],
    borderRadius: rounded.card,
    borderWidth: 1,
  },
  body: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing['3'] },
  stacked: { flexDirection: 'column', alignItems: 'flex-start', gap: spacing['2'] },
  text: { minWidth: 0, gap: 2, alignSelf: 'stretch', justifyContent: 'center' },
  grow: { flex: 1 },
});
