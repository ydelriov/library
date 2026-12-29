import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet, Text, View } from 'react-native';

import { getPrivacyContactEmail, privacyContactMailto } from '@/data/config/privacy-contact';
import { useDatabaseState } from '@/data/hooks/use-database-mode';
import { useProfile } from '@/data/hooks/use-profile';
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
 * Perfil: the Reader's country (read from the local database, or from Supabase in browsers without
 * offline mode; changing it is Épica 4), privacy policy, contact for questions and claims (Ley 1581)
 * and "Cerrar sesión".
 */
export function ProfileScreen({ onBack, onOpenPolicy, signOut }: ProfileScreenProps) {
  const { t } = useTranslation();
  const colors = useColors();
  const email = getPrivacyContactEmail();
  const profile = useProfile();
  const database = useDatabaseState();

  let country: string;
  if (profile.status === 'ready' && profile.profile) {
    country = t(`countries.${profile.profile.country}`);
  } else if (profile.status === 'loading') {
    country = t('profile.countryLoading');
  } else {
    country = t('profile.countryUnavailable');
  }
  const failed = profile.status === 'error' || (profile.status === 'ready' && !profile.profile);

  // Discreet notice when the Reader's data is not kept on this device.
  let notice: string | null = null;
  if (database.onlineReason === 'unsupported_browser') notice = t('profile.onlineOnly');
  else if (database.onlineReason === 'db_unavailable') notice = t('errors.db_unavailable');

  return (
    <Screen>
      <TextLink label={t('profile.back')} hint={t('profile.backHint')} role="button" onPress={onBack} />
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
        {t('profile.title')}
      </Text>
      {notice ? (
        <Text
          role="status"
          aria-live="polite"
          accessibilityLiveRegion="polite"
          style={[styles.notice, { color: colors.muted }]}
        >
          {notice}
        </Text>
      ) : null}

      <View style={styles.section}>
        <Text accessibilityRole="header" style={[styles.subtitle, { color: colors.text }]}>
          {t('profile.countryTitle')}
        </Text>
        <Text
          role="status"
          aria-live="polite"
          accessibilityLiveRegion="polite"
          style={[styles.body, { color: colors.text }]}
        >
          {country}
        </Text>
        {failed ? (
          <TextLink
            label={t('profile.countryRetry')}
            hint={t('profile.countryRetryHint')}
            role="button"
            onPress={profile.reload}
          />
        ) : null}
      </View>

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
  notice: { fontSize: 15 },
  section: { gap: 8 },
});
