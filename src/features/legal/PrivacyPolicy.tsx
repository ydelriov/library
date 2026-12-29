import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { getPrivacyContactEmail } from '@/data/config/privacy-contact';
import { CURRENT_POLICY_VERSION } from '@/domain/policy';
import { Screen } from '@/ui/Screen';
import { TextLink } from '@/ui/TextLink';
import { useColors } from '@/ui/theme';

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
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
        {t('privacy.title')}
      </Text>
      <Text style={[styles.version, { color: colors.text }]}>
        {t('privacy.version', { version: CURRENT_POLICY_VERSION })}
      </Text>
      <View style={[styles.notice, { borderColor: colors.border }]}>
        <Text style={[styles.body, { color: colors.text }]}>{t('privacy.draftNotice')}</Text>
      </View>
      <Text style={[styles.body, { color: colors.text }]}>{t('privacy.intro')}</Text>

      {SECTIONS.map((section) => (
        <View key={section.key} style={styles.section}>
          <Text accessibilityRole="header" style={[styles.subtitle, { color: colors.text }]}>
            {t(`privacy.${section.key}.title`)}
          </Text>
          {'items' in section ? null : (
            <Text style={[styles.body, { color: colors.text }]}>
              {t(`privacy.${section.key}.body`, { contact })}
            </Text>
          )}
          {section.key === 'rights' ? (
            <Text style={[styles.body, { color: colors.text }]}>{t('privacy.rights.body')}</Text>
          ) : null}
          {'items' in section
            ? section.items.map((item) => (
                <View key={item} style={styles.item}>
                  <Text style={[styles.body, { color: colors.text }]} importantForAccessibility="no">
                    •
                  </Text>
                  <Text style={[styles.body, styles.itemText, { color: colors.text }]}>
                    {t(`privacy.${section.key}.items.${item}`)}
                  </Text>
                </View>
              ))
            : null}
          {'after' in section
            ? section.after.map((key) => (
                <Text key={key} style={[styles.body, { color: colors.text }]}>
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
  title: { fontSize: 34, fontWeight: '700' },
  subtitle: { fontSize: 22, fontWeight: '600' },
  version: { fontSize: 17, fontWeight: '600' },
  body: { fontSize: 17, lineHeight: 24 },
  notice: { borderWidth: 1, borderRadius: 12, padding: 16 },
  section: { gap: 8 },
  item: { flexDirection: 'row', gap: 8 },
  itemText: { flex: 1 },
});
