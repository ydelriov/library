import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { MyListsScreen } from '@/features/lists/MyListsScreen';
import { setWebInert } from '@/ui/accessibility';
import { Screen } from '@/ui/Screen';
import { spacing } from '@/ui/tokens';
import { useDocumentTitle } from '@/ui/useDocumentTitle';

/**
 * Mis Listas (Historia 3.2), `/listas`: a hidden route of the tabs, so the bottom bar or the side
 * rail stays visible with Biblioteca marked (app/(tabs)/_layout.tsx). `?crear=<n>` (the
 * Biblioteca's «Crear una Lista» row) opens «Crear una Lista» once and is then removed from the
 * address, so going back or reloading does not open it again. Under Agregar it is inert on the
 * web, like the Biblioteca.
 */
export default function ListasScreen() {
  const { t } = useTranslation();
  useDocumentTitle(t('nav.documentTitle', { screen: t('lists.title') }));
  const router = useRouter();
  const focused = useIsFocused();
  const params = useLocalSearchParams<{ crear?: string | string[] }>();
  const create = Array.isArray(params.crear) ? params.crear[0] : params.crear;
  const back = useCallback(() => router.navigate('/biblioteca'), [router]);
  // Consumed once: MyListsScreen has opened its Hoja (its effect runs before this one).
  useEffect(() => {
    if (create) router.setParams({ crear: undefined });
  }, [create, router]);
  return (
    <Screen inTabs width="content">
      <View ref={(node) => setWebInert(node, !focused)} style={styles.content}>
        <MyListsScreen onBack={back} createRequest={create ?? null} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: spacing['4'] },
});
