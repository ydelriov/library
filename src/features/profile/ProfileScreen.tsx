import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet, Text, View } from 'react-native';

import { getPrivacyContactEmail, privacyContactMailto } from '@/data/config/privacy-contact';
import { Screen } from '@/ui/Screen';
import { TextLink } from '@/ui/TextLink';
import { useColors } from '@/ui/theme';

export interface ProfileScreenProps {
  onBack: () => void;
  onOpenPolicy: () => void;
  /** "Cerrar sesión" (features/auth), composed in app/profile.tsx. */
  signOut: ReactNode;
}

/**
 * Perfil: privacy policy, contact for questions and claims (Ley 1581) and "Cerrar sesión". The
 * country is shown here from the local database in Historia 1.7; changing it is Épica 4.
 */
export function ProfileScreen({ onBack, onOpenPolicy, signOut }: ProfileScreenProps) {
  const { t } = useTranslation();
  const colors = useColors();
  const email = getPrivacyContactEmail();

  return (
    <Screen>
      <TextLink label={t('profile.back')} hint={t('profile.backHint')} role="button" onPress={onBack} />
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
        {t('profile.title')}
      </Text>

      <View style={styles.section}>
        <Text accessibilityRole="header" style={[styles.subtitle, { color: colors.text }]}>
          {t('profile.privacyTitle')}
        </Text>
        <TextLink
          label={t('profile.privacyLink')}
          hint={t('profile.privacyLinkHint')}
          onPress={onOpenPolicy}
        />
      </View>

      <View style={styles.section}>
        <Text accessibilityRole="header" style={[styles.subtitle, { color: colors.text }]}>
          {t('profile.contactTitle')}
        </Text>
        <Text style={[styles.body, { color: colors.muted }]}>{t('profile.contactBody')}</Text>
        {email ? (
          <TextLink
            label={email}
            hint={t('profile.contactHint')}
            onPress={() => void Linking.openURL(privacyContactMailto(email)).catch(() => {})}
          />
        ) : (
          <Text style={[styles.body, { color: colors.text }]}>{t('profile.contactMissing')}</Text>
        )}
      </View>

      <View style={styles.section}>{signOut}</View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 34, fontWeight: '700' },
  subtitle: { fontSize: 22, fontWeight: '600' },
  body: { fontSize: 17 },
  section: { gap: 8 },
});
