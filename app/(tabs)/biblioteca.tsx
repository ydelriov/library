import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { headingProps } from '@/ui/accessibility';
import { EmptyState } from '@/ui/EmptyState';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { useDocumentTitle } from '@/ui/useDocumentTitle';

/** Biblioteca. Empty until Books can be saved (Historia 2.3); its action opens Agregar. */
export default function BibliotecaScreen() {
  const { t } = useTranslation();
  useDocumentTitle(t('nav.documentTitle', { screen: t('biblioteca.title') }));
  const router = useRouter();
  return (
    <Screen inTabs width="content">
      <Text variant="headline-lg" {...headingProps(1)}>
        {t('biblioteca.title')}
      </Text>
      <EmptyState
        title={t('biblioteca.emptyTitle')}
        body={t('biblioteca.emptyBody')}
        action={{
          label: t('biblioteca.add'),
          hint: t('biblioteca.addHint'),
          onPress: () => router.push('/agregar'),
        }}
      />
    </Screen>
  );
}
