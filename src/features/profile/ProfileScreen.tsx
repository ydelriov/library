import { useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, StyleSheet, View } from 'react-native';

import { getPrivacyContactEmail, privacyContactMailto } from '@/data/config/privacy-contact';
import { useDatabaseState } from '@/data/hooks/use-database-mode';
import { useProfile } from '@/data/hooks/use-profile';
import { useSignInAgain, useSyncStatus } from '@/data/hooks/use-sync-status';
import { headingProps } from '@/ui/accessibility';
import { NoticeBanner } from '@/ui/NoticeBanner';
import { Screen } from '@/ui/Screen';
import { Text } from '@/ui/Text';
import { TextLink } from '@/ui/TextLink';

export interface ProfileScreenProps {
  onOpenPolicy: () => void;
  /** "Cerrar sesión" (features/auth), composed in app/(tabs)/perfil.tsx. */
  signOut: ReactNode;
  /** Bumped by the route each time the Reader comes back to Perfil: the country is read again. */
  visit?: number;
}

/**
 * Perfil (a tab of the main navigation): the Reader's country (read from the local database, or
 * from Supabase in browsers without offline mode; changing it is Épica 4), privacy policy, contact
 * for questions and claims (Ley 1581) and "Cerrar sesión". Also how many changes wait to go up,
 * a notice when the server refused some for good (`outbox_dead`), and «Volver a entrar» when the
 * upload's session expired.
 */
export function ProfileScreen({ onOpenPolicy, signOut, visit = 0 }: ProfileScreenProps) {
  const { t } = useTranslation();
  const email = getPrivacyContactEmail();
  const profile = useProfile();
  const database = useDatabaseState();
  const { dead, pending, sessionExpired } = useSyncStatus();
  const signInAgain = useSignInAgain();
  const { reload } = profile;
  useEffect(() => {
    if (visit > 0) reload();
  }, [visit, reload]);

  let country: string;
  if (profile.status === 'ready' && profile.profile) {
    country = t(`countries.${profile.profile.country}`);
  } else if (profile.status === 'loading') {
    country = t('profile.countryLoading');
  } else {
    country = t('profile.countryUnavailable');
  }
  const failed = profile.status === 'error' || (profile.status === 'ready' && !profile.profile);

  // Notice when the Reader's data is not kept on this device.
  let notice: string | null = null;
  if (database.onlineReason === 'unsupported_browser') notice = t('profile.onlineOnly');
  else if (database.onlineReason === 'db_unavailable') notice = t('errors.db_unavailable');

  return (
    <Screen inTabs>
      <Text variant="headline-lg" {...headingProps(1)}>
        {t('profile.title')}
      </Text>
      {notice ? <NoticeBanner text={notice} /> : null}
      {sessionExpired ? (
        <NoticeBanner
          icon
          tone="error"
          text={t('sync.sessionExpired')}
          action={{ label: t('sync.signIn'), hint: t('sync.signInHint'), onPress: () => void signInAgain() }}
        />
      ) : null}
      {dead > 0 ? <NoticeBanner icon tone="warning" text={t('sync.deadNotice')} /> : null}
      {pending > 0 ? (
        <Text variant="body" color="inkSecondary">
          {t('sync.pending', { count: pending })}
        </Text>
      ) : null}

      <View style={styles.section}>
        <Text variant="title" {...headingProps(2)}>
          {t('profile.countryTitle')}
        </Text>
        <Text variant="body" role="status" aria-live="polite" accessibilityLiveRegion="polite">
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
        <Text variant="title" {...headingProps(2)}>
          {t('profile.privacyTitle')}
        </Text>
        <TextLink
          label={t('profile.privacyLink')}
          hint={t('profile.privacyLinkHint')}
          onPress={onOpenPolicy}
        />
      </View>

      <View style={styles.section}>
        <Text variant="title" {...headingProps(2)}>
          {t('profile.contactTitle')}
        </Text>
        <Text variant="body" color="inkSecondary">
          {t('profile.contactBody')}
        </Text>
        {email ? (
          <TextLink
            label={email}
            hint={t('profile.contactHint')}
            onPress={() => void Linking.openURL(privacyContactMailto(email)).catch(() => {})}
          />
        ) : (
          <Text variant="body">{t('profile.contactMissing')}</Text>
        )}
      </View>

      <View style={styles.section}>{signOut}</View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: 8 },
});
