import type { AppleSignInButtonProps } from './AppleSignInButton';
import { ProviderButton } from './ProviderButton';

/**
 * Apple's native button does not exist in the browser: "Continuar con Apple" is the same button as
 * Google's, and expo-apple-authentication stays out of the web bundle.
 */
export function AppleSignInButton({
  label,
  hint,
  loadingLabel,
  disabled,
  busy,
  colors,
  onPress,
}: AppleSignInButtonProps) {
  return (
    <ProviderButton
      label={label}
      hint={hint}
      loadingLabel={loadingLabel}
      loading={busy}
      disabled={disabled}
      colors={colors}
      onPress={onPress}
    />
  );
}
