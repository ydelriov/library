import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, useColorScheme } from 'react-native';

import { signOut } from '@/data/auth/google';

/**
 * "Cerrar sesión". The local session is always removed (even offline); the session guard in
 * app/_layout.tsx then takes the Reader back to the sign-in screen.
 */
export function SignOutButton() {
  const { t } = useTranslation();
  const dark = useColorScheme() === 'dark';
  const [loading, setLoading] = useState(false);

  async function handlePress() {
    if (loading) return;
    setLoading(true);
    await signOut();
    setLoading(false);
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('home.signOut')}
      accessibilityHint={t('home.signOutHint')}
      accessibilityState={{ disabled: loading, busy: loading }}
      disabled={loading}
      onPress={handlePress}
      // react-native-web also reports keyboard focus (absent on native).
      style={({ pressed, focused }: { pressed: boolean; focused?: boolean }) => [
        styles.button,
        { borderColor: dark ? '#F2F2F2' : '#1A1A1A', opacity: loading || pressed ? 0.6 : 1 },
        focused ? [styles.focusRing, { outlineColor: dark ? '#A8C7FA' : '#0B57D0' }] : null,
      ]}
    >
      <Text style={[styles.text, { color: dark ? '#F2F2F2' : '#1A1A1A' }]}>
        {loading ? t('home.signingOut') : t('home.signOut')}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 20,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  text: { fontSize: 17, fontWeight: '600' },
  focusRing: { outlineStyle: 'solid', outlineWidth: 3, outlineOffset: 2 },
});
