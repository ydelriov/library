import { useTranslation } from 'react-i18next';
import { ScrollView, StyleSheet, Text, useColorScheme, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { getGreetingPeriod } from '@/domain/greeting';
import { SignOutButton } from '@/features/auth/SignOutButton';

const palette = {
  light: { background: '#FFFFFF', text: '#1A1A1A', muted: '#4A4A4A' },
  dark: { background: '#121212', text: '#F2F2F2', muted: '#C7C7C7' },
};

// Provisional home for a signed-in Reader until onboarding exists (Story 1.4).
export default function HomeScreen() {
  const { t } = useTranslation();
  const colors = palette[useColorScheme() === 'dark' ? 'dark' : 'light'];
  const greeting = t(`welcome.greeting.${getGreetingPeriod(new Date())}`);

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: colors.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.column}>
          <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
            {t('welcome.title')}
          </Text>
          <Text style={[styles.greeting, { color: colors.text }]}>{greeting}</Text>
          <Text style={[styles.body, { color: colors.muted }]}>{t('welcome.body')}</Text>
          <SignOutButton />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1 },
  content: { flexGrow: 1, justifyContent: 'center', padding: 24 },
  // Readable column on wide screens (web, tablets); full width on phones.
  column: { width: '100%', maxWidth: 480, alignSelf: 'center', gap: 12 },
  title: { fontSize: 34, fontWeight: '700' },
  greeting: { fontSize: 22, fontWeight: '600' },
  body: { fontSize: 17 },
});
