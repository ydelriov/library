import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { COUNTRY_CODES, type CountryCode } from '@/domain/countries';
import { Icon } from '@/ui/icons/Icon';
import { Text } from '@/ui/Text';
import { focusStyles, useColors, type FocusableState } from '@/ui/theme';
import { rounded, spacing } from '@/ui/tokens';

export interface CountryPickerProps {
  value: CountryCode;
  disabled?: boolean;
  onChange: (country: CountryCode) => void;
}

/**
 * Accessible single choice (radio group) of the offered countries, Colombia first. Each option
 * announces its name and whether it is selected; on the web each one is reachable with Tab and
 * chosen with Enter or Space. The chosen one has a tint, a 1.5 `accent` border (≥ 3:1) and a
 * check, never color alone (DESIGN.md § Regla de la selección).
 */
export function CountryPicker({ value, disabled = false, onChange }: CountryPickerProps) {
  const { t } = useTranslation();
  const colors = useColors();

  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={t('onboarding.countryLabel')} style={styles.group}>
      {COUNTRY_CODES.map((code) => {
        const selected = code === value;
        const name = t(`countries.${code}`);
        return (
          <Pressable
            key={code}
            accessibilityRole="radio"
            accessibilityLabel={name}
            accessibilityState={{ checked: selected, disabled }}
            // react-native-web reads the ARIA prop (accessibilityState.checked is not mapped).
            aria-checked={selected}
            disabled={disabled}
            onPress={() => onChange(code)}
            style={({ pressed, focused }: FocusableState) => [
              styles.option,
              {
                borderColor: selected ? colors.accent : colors.fieldBorder,
                backgroundColor: selected ? colors.accentTint : colors.surface,
                opacity: pressed ? 0.8 : 1,
              },
              focused ? [focusStyles.ring, { outlineColor: colors.focusRing }] : null,
            ]}
          >
            <View style={styles.check} importantForAccessibility="no-hide-descendants">
              {selected ? <Icon name="check" color={colors.accent} size={20} /> : null}
            </View>
            <Text
              variant="body"
              color={selected ? 'accent' : 'ink'}
              weight={selected ? '700' : undefined}
              style={styles.label}
            >
              {name}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing['2'] },
  option: {
    minHeight: spacing['target-min'],
    borderWidth: 1.5,
    borderRadius: rounded.full,
    paddingHorizontal: spacing['4'],
    paddingVertical: spacing['2'],
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing['3'],
  },
  check: { width: 20, height: 20, alignItems: 'center', justifyContent: 'center' },
  label: { flexShrink: 1 },
});
