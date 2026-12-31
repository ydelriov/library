import { useTranslation } from 'react-i18next';

import { headingProps } from '@/ui/accessibility';
import { EmptyState } from '@/ui/EmptyState';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { useDocumentTitle } from '@/ui/useDocumentTitle';

/** Descubrir. Its content arrives in H3 (Épica 11); until then it says «Pronto». */
export default function DescubrirScreen() {
  const { t } = useTranslation();
  useDocumentTitle(t('nav.documentTitle', { screen: t('descubrir.title') }));
  return (
    <Screen inTabs width="content">
      <Text variant="headline-lg" {...headingProps(1)}>
        {t('descubrir.title')}
      </Text>
      <EmptyState title={t('descubrir.soonTitle')} body={t('descubrir.soonBody')} />
    </Screen>
  );
}
