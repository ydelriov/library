import * as AppleAuthentication from 'expo-apple-authentication';
import { StyleSheet, View } from 'react-native';

export interface AppleSignInButtonProps {
  label: string;
  hint: string;
  disabled: boolean;
  busy: boolean;
  dark: boolean;
  onPress: () => void;
}

/**
 * Apple's own "Continuar con Apple" button (App Store guideline 4.8), used on iOS. It cannot show a
 * spinner, so it is dimmed and ignores touches while a sign-in runs. The web variant
 * (AppleSignInButton.web.tsx) keeps expo-apple-authentication out of the web bundle.
 */
export function AppleSignInButton({ label, hint, disabled, busy, dark, onPress }: AppleSignInButtonProps) {
  return (
    <View pointerEvents={disabled ? 'none' : 'auto'} style={{ opacity: disabled ? 0.5 : 1 }}>
      <AppleAuthentication.AppleAuthenticationButton
        accessibilityLabel={label}
        accessibilityHint={hint}
        accessibilityState={{ disabled, busy }}
        buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
        buttonStyle={
          dark
            ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
            : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
        }
        cornerRadius={12}
        onPress={onPress}
        style={styles.button}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // The official button needs an explicit size; 48 matches the other buttons.
  button: { height: 48, width: '100%' },
});
