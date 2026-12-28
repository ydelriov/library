import type { AppleSignInButtonProps } from './AppleSignInButton';

/**
 * Apple's native button does not exist in the browser, and "Continuar con Apple" is hidden on the
 * web until Historia 1.5. Renders nothing, so expo-apple-authentication stays out of the bundle.
 */
export function AppleSignInButton(_props: AppleSignInButtonProps) {
  return null;
}
