import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text, View } from 'react-native';

import { acceptConsent } from '@/data/auth/consent';
import { recheckOnboarding, useOnboardingState } from '@/data/hooks/use-onboarding';
import { DEFAULT_COUNTRY, type CountryCode } from '@/domain/countries';
import { CURRENT_POLICY_VERSION } from '@/domain/policy';
import type { AppErrorCode } from '@/domain/result';
import { Button } from '@/ui/Button';
import { Screen } from '@/ui/Screen';
import { TextLink } from '@/ui/TextLink';
import { useColors } from '@/ui/theme';

import { CountryPicker } from './CountryPicker';

export interface OnboardingScreenProps {
  /** Opens the privacy policy (the route lives in app/). */
  onReadPolicy: () => void;
  /** "Cerrar sesión" (features/auth), composed in app/onboarding.tsx. */
  signOut: ReactNode;
}

/**
 * First screen after signing in, until the consent is registered (Ley 1581): country (Colombia
 * preselected), link to the policy and "Aceptar". Accepting needs a connection; on success the
 * onboarding guard in app/_layout.tsx takes the Reader home.
 */
export function OnboardingScreen({ onReadPolicy, signOut }: OnboardingScreenProps) {
  const { t } = useTranslation();
  const colors = useColors();
  const [country, setCountry] = useState<CountryCode>(DEFAULT_COUNTRY);
  const [loading, setLoading] = useState(false);
  const [errorCode, setErrorCode] = useState<AppErrorCode | null>(null);
  const [rechecking, setRechecking] = useState(false);
  // The check of an earlier acceptance failed: the Reader may have accepted on another device.
  const unverified = useOnboardingState().status === 'unverified';

  async function handleRecheck() {
    if (rechecking) return;
    setRechecking(true);
    await recheckOnboarding();
    setRechecking(false);
  }
  // Guards a double tap that arrives before the disabled state is rendered.
  const busy = useRef(false);

  async function handleAccept() {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    setErrorCode(null);
    const result = await acceptConsent(country);
    busy.current = false;
    setLoading(false);
    if (!result.ok) setErrorCode(result.error.code);
  }

  return (
    <Screen>
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
        {t('onboarding.title')}
      </Text>
      <Text style={[styles.body, { color: colors.muted }]}>{t('onboarding.body')}</Text>

      {unverified ? (
        <View accessibilityLiveRegion="polite" style={styles.section}>
          <Text accessibilityRole="alert" style={[styles.body, { color: colors.error }]}>
            {t('onboarding.unverified')}
          </Text>
          <Button
            label={t('onboarding.recheck')}
            hint={t('onboarding.recheckHint')}
            loadingLabel={t('onboarding.rechecking')}
            loading={rechecking}
            onPress={handleRecheck}
          />
        </View>
      ) : null}

      <View style={styles.section}>
        <Text accessibilityRole="header" style={[styles.subtitle, { color: colors.text }]}>
          {t('onboarding.countryLabel')}
        </Text>
        <Text style={[styles.body, { color: colors.muted }]}>{t('onboarding.countryHelp')}</Text>
        <CountryPicker value={country} disabled={loading} onChange={setCountry} />
      </View>

      <View style={styles.section}>
        <Text accessibilityRole="header" style={[styles.subtitle, { color: colors.text }]}>
          {t('onboarding.consentTitle')}
        </Text>
        <Text style={[styles.body, { color: colors.text }]}>
          {t('onboarding.consentBody', { version: CURRENT_POLICY_VERSION })}
        </Text>
        <TextLink
          label={t('onboarding.readPolicy')}
          hint={t('onboarding.readPolicyHint')}
          onPress={onReadPolicy}
        />
      </View>

      <Button
        label={t('onboarding.accept')}
        hint={t('onboarding.acceptHint')}
        loadingLabel={t('onboarding.accepting')}
        loading={loading}
        onPress={handleAccept}
      />

      {errorCode ? (
        <View accessibilityLiveRegion="polite">
          <Text accessibilityRole="alert" style={[styles.error, { color: colors.error }]}>
            {t(`errors.${errorCode}`)}
          </Text>
        </View>
      ) : null}

      <View style={styles.section}>
        <Text style={[styles.body, { color: colors.muted }]}>{t('onboarding.signOutTitle')}</Text>
        {signOut}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 34, fontWeight: '700' },
  subtitle: { fontSize: 22, fontWeight: '600' },
  body: { fontSize: 17 },
  section: { gap: 12 },
  error: { fontSize: 16 },
});
