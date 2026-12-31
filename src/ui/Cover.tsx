import { Image } from 'expo-image';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Text } from './Text';
import { useTheme } from './theme';
import { components, rounded, spacing } from './tokens';

export interface CoverProps {
  /** https image of the Catálogo; without it (or if it fails) the text cover is drawn. */
  uri: string | null;
  title: string;
  /** First author, for the text cover. */
  author?: string | null;
  /**
   * `card` 92 × 138 (Tarjeta, Resultado), `hero` 156 × 232 (Libro actual, Ficha) or `mini` 40 × 60
   * (Fila de libro; its text cover is the plain block, too small for words).
   */
  size?: 'card' | 'hero' | 'mini';
}

/**
 * Portada (DESIGN.md § Components): the Catálogo image with 14 corners and an object shadow, or the
 * Portada de texto (`surface-raised` with the title in Literata and the author in `label`), never a
 * broken-image icon. It is an image: hidden from screen readers (the title is next to it) and it
 * does not scale with the system font size.
 */
export function Cover({ uri, title, author, size = 'card' }: CoverProps) {
  const { colors, elevation } = useTheme();
  const [failed, setFailed] = useState<string | null>(null);
  const mini = size === 'mini';
  const dimensions = mini ? components.coverMini : components.cover[size];
  const showImage = uri !== null && failed !== uri;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={[
        styles.cover,
        dimensions,
        mini ? styles.mini : null,
        { backgroundColor: colors.surfaceRaised, boxShadow: elevation.cover },
      ]}
    >
      {showImage ? (
        <Image
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={150}
          accessible={false}
          onError={() => setFailed(uri)}
        />
      ) : mini ? null : (
        <View style={styles.textCover}>
          <Text
            variant="book-title-sm"
            allowFontScaling={false}
            numberOfLines={size === 'hero' ? 7 : 4}
          >
            {title}
          </Text>
          {author ? (
            <Text variant="label" color="inkSecondary" allowFontScaling={false} numberOfLines={2}>
              {author}
            </Text>
          ) : null}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { borderRadius: rounded.cover, overflow: 'hidden' },
  mini: { borderRadius: rounded['cover-sm'] },
  textCover: { flex: 1, padding: spacing['2'], gap: spacing['1'], justifyContent: 'space-between' },
});
