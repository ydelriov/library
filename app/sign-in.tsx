import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { SignInScreen } from '@/features/auth/SignInScreen';
import { useDocumentTitle } from '@/ui/useDocumentTitle';

/**
 * `?error=&provider=` come from app/auth-callback.tsx after a failed web sign-in. They are read once
 * and removed from the URL, so a reload or a bookmark never shows a stale error.
 */
export default function SignInRoute() {
  const { t } = useTranslation();
  useDocumentTitle(t('nav.documentTitle', { screen: t('signIn.documentScreen') }));
  const router = useRouter();
  const params = useLocalSearchParams<{ error?: string; provider?: string }>();
  const [initial] = useState(params);

  useEffect(() => {
    if (initial.error !== undefined || initial.provider !== undefined) {
      router.setParams({ error: undefined, provider: undefined });
    }
  }, [initial, router]);

  return <SignInScreen initialError={initial.error} initialProvider={initial.provider} />;
}
