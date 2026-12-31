import { useIsFocused, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { LibraryScreen } from '@/features/library/LibraryScreen';
import { headingProps, setWebInert } from '@/ui/accessibility';
import { addFlowPath, webHref } from '@/ui/navigation/destinations';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { spacing } from '@/ui/tokens';
import { useDocumentTitle } from '@/ui/useDocumentTitle';

/**
 * Biblioteca: the Reader's Libros (Historia 2.3), with filters and «Cambiar Estado» (2.7); a row
 * opens its Ficha del libro (2.8); empty, its action opens Agregar. Under Agregar (a modal flow)
 * it is inert on the web, so its notices and controls are not found twice. The «Mis Listas» row
 * opens Mis Listas (Historia 3.2).
 */
export default function BibliotecaScreen() {
  const { t } = useTranslation();
  useDocumentTitle(t('nav.documentTitle', { screen: t('biblioteca.title') }));
  const router = useRouter();
  const focused = useIsFocused();
  return (
    <Screen inTabs width="content">
      <View ref={(node) => setWebInert(node, !focused)} style={styles.content}>
        <Text variant="headline-lg" {...headingProps(1)}>
          {t('biblioteca.title')}
        </Text>
        <LibraryScreen
          // iPhone and Android: the Escáner (Historia 2.10); the web: the ISBN field.
          onAdd={() => router.push(addFlowPath())}
          onOpen={(bookId) => router.push({ pathname: '/libro/[id]', params: { id: bookId } })}
          bookHref={(bookId) => webHref(`/libro/${bookId}`)}
          // Historia 3.2: Mis Listas; without Listas, «Crear una Lista» opens it with the Hoja.
          onOpenLists={() => router.push('/listas')}
          onCreateList={() => router.push({ pathname: '/listas', params: { crear: String(Date.now()) } })}
          listsHref={webHref('/listas')}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing['4'] },
});
