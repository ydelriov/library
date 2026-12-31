import { useRef, useState, type ComponentRef } from 'react';
import {
  Platform,
  StyleSheet,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type TextInputProps,
} from 'react-native';

import { IconButton } from './IconButton';
import { Icon } from './icons/Icon';
import { Text } from './Text';
import { focusStyles, useColors } from './theme';
import { components, rounded, spacing, typography } from './tokens';
import { fontStyle, useTypography } from './typography';

export interface TextFieldProps {
  /** Visible label above the field, also its accessible name. */
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  /** Error under the field, in `error` with an icon (never color alone). */
  error?: string | null;
  /** Extra help under the field, in `ink-secondary`. */
  help?: string;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  /** Web: which on-screen keyboard to show (`numeric`, `text`…). */
  inputMode?: TextInputProps['inputMode'];
  returnKeyType?: TextInputProps['returnKeyType'];
  autoCapitalize?: TextInputProps['autoCapitalize'];
  autoComplete?: TextInputProps['autoComplete'];
  autoCorrect?: boolean;
  /** Enter on the keyboard (web) or the return key (phone). */
  onSubmit?: () => void;
  onBlur?: () => void;
  /** Base for the ids that tie the label and the error to the field on the web. */
  id: string;
  /**
   * A Botón de ícono after the field while it has text («Borrar búsqueda»): empties it with
   * `onChangeText('')` and gives the focus back to the field.
   */
  clearLabel?: string;
  /** Takes the focus when it appears (and opens the keyboard on the phone). */
  autoFocus?: boolean;
}

/**
 * Campo de texto de una línea (DESIGN.md): pill on `surface` with the functional 1.5 border
 * (`field-border`), at least 48 high, visible label above in `meta`, error below with an icon.
 */
export function TextField({
  label,
  value,
  onChangeText,
  error,
  help,
  placeholder,
  keyboardType,
  inputMode,
  returnKeyType,
  autoCapitalize,
  autoComplete,
  autoCorrect,
  onSubmit,
  onBlur,
  id,
  clearLabel,
  autoFocus,
}: TextFieldProps) {
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const colors = useColors();
  const settings = useTypography();
  const [focused, setFocused] = useState(false);
  const labelId = `${id}-label`;
  const errorId = `${id}-error`;
  const helpId = `${id}-help`;
  const describedBy = [error ? errorId : null, help ? helpId : null].filter(Boolean).join(' ');
  const web =
    Platform.OS === 'web'
      ? {
          'aria-invalid': error ? true : undefined,
          'aria-describedby': describedBy || undefined,
        }
      : {};
  return (
    <View style={styles.container}>
      <Text variant="meta" weight="600" nativeID={labelId}>
        {label}
      </Text>
      <View style={styles.row}>
        <TextInput
          ref={input}
          autoFocus={autoFocus}
          nativeID={id}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.inkSecondary}
          keyboardType={keyboardType}
          inputMode={inputMode}
          returnKeyType={returnKeyType}
          autoCapitalize={autoCapitalize}
          autoCorrect={autoCorrect}
          autoComplete={autoComplete}
          spellCheck={autoCorrect}
          accessibilityLabel={label}
          accessibilityLabelledBy={labelId}
          accessibilityHint={error ?? help}
          onSubmitEditing={onSubmit}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            onBlur?.();
          }}
          {...web}
          style={[
            fontStyle('body', settings),
            styles.input,
            {
              color: colors.ink,
              backgroundColor: colors.surface,
              borderColor: error ? colors.error : colors.fieldBorder,
            },
            styles.grow,
            focused && Platform.OS === 'web' ? [focusStyles.ring, { outlineColor: colors.focusRing }] : null,
          ]}
        />
        {clearLabel && value ? (
          <IconButton
            icon="cerrar"
            label={clearLabel}
            onPress={() => {
              onChangeText('');
              input.current?.focus();
            }}
          />
        ) : null}
      </View>
      {error ? (
        <View style={styles.message}>
          <Icon name="alerta" color={colors.error} size={20} />
          <Text
            variant="meta"
            color="error"
            nativeID={errorId}
            role="alert"
            accessibilityLiveRegion="polite"
            style={styles.messageText}
          >
            {error}
          </Text>
        </View>
      ) : null}
      {help ? (
        <Text variant="meta" color="inkSecondary" nativeID={helpId}>
          {help}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing['2'] },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing['2'] },
  grow: { flex: 1, minWidth: 0 },
  input: {
    minHeight: spacing['target-min'],
    borderWidth: components.textField.borderWidth,
    borderRadius: rounded.full,
    paddingHorizontal: components.textField.paddingX,
    paddingVertical: spacing['2'],
    // The line height of `body` would clip the caret on Android; the field grows with the text.
    lineHeight: Math.round(typography.body.fontSize * 1.25),
  },
  message: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing['2'] },
  messageText: { flex: 1 },
});
