import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { LibraryScreen } from '@/features/library/LibraryScreen';
import { headingProps } from '@/ui/accessibility';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { useDocumentTitle } from '@/ui/useDocumentTitle';

/** Biblioteca: the Reader's Libros (Historia 2.3); empty, its action opens Agregar. */
export default function BibliotecaScreen() {
  const { t } = useTranslation();
  useDocumentTitle(t('nav.documentTitle', { screen: t('biblioteca.title') }));
  const router = useRouter();
  return (
    <Screen inTabs width="content">
      <Text variant="headline-lg" {...headingProps(1)}>
        {t('biblioteca.title')}
      </Text>
      <LibraryScreen onAdd={() => router.push('/agregar')} />
    </Screen>
  );
}
