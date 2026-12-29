import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { StyleSheet, Text } from 'react-native';

import { getGreetingPeriod } from '@/domain/greeting';
import { Screen } from '@/ui/Screen';
import { TextLink } from '@/ui/TextLink';
import { useColors } from '@/ui/theme';

// Provisional home for a Reader who completed the onboarding, until the Library exists.
export default function HomeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useColors();
  const greeting = t(`welcome.greeting.${getGreetingPeriod(new Date())}`);

  return (
    <Screen centered>
      <Text accessibilityRole="header" style={[styles.title, { color: colors.text }]}>
        {t('welcome.title')}
      </Text>
      <Text style={[styles.greeting, { color: colors.text }]}>{greeting}</Text>
      <Text style={[styles.body, { color: colors.muted }]}>{t('welcome.body')}</Text>
      <TextLink
        label={t('home.profile')}
        hint={t('home.profileHint')}
        onPress={() => router.push('/profile')}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 34, fontWeight: '700' },
  greeting: { fontSize: 22, fontWeight: '600' },
  body: { fontSize: 17 },
});
