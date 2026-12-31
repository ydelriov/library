import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { useOnboardingState } from '@/data/hooks/use-onboarding';
import { useSession } from '@/data/hooks/use-session';
import { PrivacyPolicy } from '@/features/legal/PrivacyPolicy';
import { useDocumentTitle } from '@/ui/useDocumentTitle';

/**
 * The privacy policy (`/privacidad` on the web). Outside the guards: it opens signed in or out.
 * Back returns to where it was opened from; opened directly (no history), it goes to the screen the
 * guards allow: sign-in, onboarding or home.
 */
export default function PrivacyRoute() {
  const { t } = useTranslation();
  useDocumentTitle(t('nav.documentTitle', { screen: t('privacy.title') }));
  const router = useRouter();
  const session = useSession();
  const onboarding = useOnboardingState();

  function handleBack() {
    if (router.canGoBack()) {
      router.back();
    } else if (session.status !== 'signedIn') {
      router.replace('/sign-in');
    } else {
      router.replace(onboarding.status === 'done' ? '/' : '/onboarding');
    }
  }

  return <PrivacyPolicy onBack={handleBack} />;
}
