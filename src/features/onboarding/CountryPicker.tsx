import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { COUNTRY_CODES, type CountryCode } from '@/domain/countries';
import { focusStyles, useColors, type FocusableState } from '@/ui/theme';

export interface CountryPickerProps {
  value: CountryCode;
  disabled?: boolean;
  onChange: (country: CountryCode) => void;
}

/**
 * Accessible single choice (radio group) of the offered countries, Colombia first. Each option
 * announces its name and whether it is selected; on the web each one is reachable with Tab and
 * chosen with Enter or Space.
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
                borderColor: selected ? colors.text : colors.border,
                backgroundColor: selected ? colors.selected : colors.background,
                opacity: pressed ? 0.7 : 1,
              },
              focused ? [focusStyles.ring, { outlineColor: colors.focus }] : null,
            ]}
          >
            <View
              style={[styles.radio, { borderColor: selected ? colors.text : colors.border }]}
              importantForAccessibility="no-hide-descendants"
            >
              {selected ? <View style={[styles.dot, { backgroundColor: colors.text }]} /> : null}
            </View>
            <Text style={[styles.label, { color: colors.text }, selected ? styles.selected : null]}>
              {name}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  option: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  label: { fontSize: 17, flexShrink: 1 },
  selected: { fontWeight: '600' },
});
