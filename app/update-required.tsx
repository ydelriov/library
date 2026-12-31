import { Platform } from 'react-native';
import { useTranslation } from 'react-i18next';

import { UpdateRequiredScreen } from '@/features/session/UpdateRequiredScreen';
import { useDocumentTitle } from '@/ui/useDocumentTitle';

/**
 * Only reachable signed in when the server answered `app_outdated` (guard in app/_layout.tsx):
 * nothing else can be used until the app is updated. On the web, reloading loads the new version.
 */
export default function UpdateRequiredRoute() {
  const { t } = useTranslation();
  useDocumentTitle(t('nav.documentTitle', { screen: t('updateRequired.title') }));
  return (
    <UpdateRequiredScreen
      onReload={Platform.OS === 'web' ? () => globalThis.location?.reload() : undefined}
    />
  );
}
