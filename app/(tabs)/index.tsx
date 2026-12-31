import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { headingProps, visuallyHidden } from '@/ui/accessibility';
import { EmptyState } from '@/ui/EmptyState';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { useDocumentTitle } from '@/ui/useDocumentTitle';
import { Wordmark } from '@/ui/Wordmark';

/**
 * Leyendo, the home destination. Until the Reader has Books (Historia 2.3 onwards) it shows the
 * empty state, whose action opens Agregar. The «Leyendo» heading is for screen readers only,
 * next to the wordmark (EXPERIENCE.md § Accessibility Floor).
 */
export default function LeyendoScreen() {
  const { t } = useTranslation();
  useDocumentTitle(t('nav.documentTitle', { screen: t('leyendo.title') }));
  const router = useRouter();
  return (
    <Screen inTabs width="content">
      <View style={styles.header}>
        <Wordmark label={t('brand.name')} />
        <Text style={visuallyHidden} {...headingProps(1)}>
          {t('leyendo.title')}
        </Text>
      </View>
      <EmptyState
        title={t('leyendo.emptyTitle')}
        body={t('leyendo.emptyBody')}
        action={{
          label: t('leyendo.add'),
          hint: t('leyendo.addHint'),
          onPress: () => router.push('/agregar'),
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 48 },
});
