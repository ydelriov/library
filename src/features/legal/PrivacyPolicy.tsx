import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { getPrivacyContactEmail } from '@/data/config/privacy-contact';
import { CURRENT_POLICY_VERSION } from '@/domain/policy';
import { headingProps } from '@/ui/accessibility';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { TextLink } from '@/ui/TextLink';
import { useColors } from '@/ui/theme';
import { rounded, spacing } from '@/ui/tokens';

const SECTIONS = [
  { key: 'controller' },
  { key: 'data', items: ['account', 'country', 'consent', 'library', 'usage'] },
  { key: 'purposes', items: ['account', 'sync', 'stores', 'proof', 'improve'] },
  {
    key: 'rights',
    items: ['know', 'update', 'proof', 'informed', 'revoke', 'complain'],
    after: ['how', 'deadlines'],
  },
  { key: 'hosting' },
] as const;

export interface PrivacyPolicyProps {
  onBack: () => void;
}

/**
 * The privacy policy draft (version CURRENT_POLICY_VERSION) until the legal review of Historia
 * 10.5. Opens signed in or out (web: `/privacidad`). The only personal data in it is the configured
 * contact email.
 */
export function PrivacyPolicy({ onBack }: PrivacyPolicyProps) {
  const { t } = useTranslation();
  const colors = useColors();
  const contact = getPrivacyContactEmail() ?? t('profile.contactMissing');

  return (
    <Screen>
      <TextLink label={t('privacy.back')} hint={t('privacy.backHint')} role="button" onPress={onBack} />
      <Text variant="headline-lg" {...headingProps(1)}>
        {t('privacy.title')}
      </Text>
      <Text variant="meta-strong" color="inkSecondary">
        {t('privacy.version', { version: CURRENT_POLICY_VERSION })}
      </Text>
      <View style={[styles.notice, { backgroundColor: colors.surfaceRaised }]}>
        <Text variant="body-sm">{t('privacy.draftNotice')}</Text>
      </View>
      <Text variant="body">{t('privacy.intro')}</Text>

      {SECTIONS.map((section) => (
        <View key={section.key} style={styles.section}>
          <Text variant="title" {...headingProps(2)}>
            {t(`privacy.${section.key}.title`)}
          </Text>
          {'items' in section ? null : (
            <Text variant="body">
              {t(`privacy.${section.key}.body`, { contact })}
            </Text>
          )}
          {section.key === 'rights' ? (
            <Text variant="body">{t('privacy.rights.body')}</Text>
          ) : null}
          {'items' in section
            ? section.items.map((item) => (
                <View key={item} style={styles.item}>
                  <Text variant="body" color="accent" importantForAccessibility="no">
                    •
                  </Text>
                  <Text variant="body" style={styles.itemText}>
                    {t(`privacy.${section.key}.items.${item}`)}
                  </Text>
                </View>
              ))
            : null}
          {'after' in section
            ? section.after.map((key) => (
                <Text key={key} variant="body">
                  {t(`privacy.${section.key}.${key}`, { contact })}
                </Text>
              ))
            : null}
        </View>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  notice: { borderRadius: rounded.card, padding: spacing['4'] },
  section: { gap: spacing['2'] },
  item: { flexDirection: 'row', gap: spacing['2'] },
  itemText: { flex: 1 },
});
