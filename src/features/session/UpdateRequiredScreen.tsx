import { useTranslation } from 'react-i18next';
import { Platform } from 'react-native';

import { headingProps } from '@/ui/accessibility';
import { Button } from '@/ui/Button';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';

export interface UpdateRequiredScreenProps {
  /** Web: reloads the page, which loads the newest version. Absent on the phone (the store updates it). */
  onReload?: () => void;
}

/**
 * Mandatory update (Historia 2.4): the server no longer accepts this version's changes
 * (`app_outdated`). Full screen, without the navigation, until the app is updated. The changes kept
 * on this device stay there and go up once the new version opens.
 */
export function UpdateRequiredScreen({ onReload }: UpdateRequiredScreenProps) {
  const { t } = useTranslation();
  const web = Platform.OS === 'web';
  return (
    <Screen centered>
      <Text variant="headline" {...headingProps(1)}>
        {t('updateRequired.title')}
      </Text>
      <Text variant="body" color="inkSecondary">
        {t(web ? 'updateRequired.bodyWeb' : 'updateRequired.body')}
      </Text>
      {onReload ? (
        <Button label={t('updateRequired.reload')} hint={t('updateRequired.reloadHint')} onPress={onReload} />
      ) : null}
    </Screen>
  );
}
