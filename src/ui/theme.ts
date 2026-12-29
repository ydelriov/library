import { StyleSheet, useColorScheme } from 'react-native';

/** Colors shared by the screens (WCAG AA on their background, light and dark). */
export const palette = {
  light: {
    background: '#FFFFFF',
    text: '#1A1A1A',
    muted: '#4A4A4A',
    border: '#767676',
    selected: '#EEF3FD',
    button: '#1A1A1A',
    // `button` at 50% over the background: dims without fading the focus ring.
    buttonDisabled: '#8C8C8C',
    buttonText: '#FFFFFF',
    link: '#0B57D0',
    error: '#B3261E',
    focus: '#0B57D0',
  },
  dark: {
    background: '#121212',
    text: '#F2F2F2',
    muted: '#C7C7C7',
    border: '#8E8E8E',
    selected: '#1F2A3D',
    button: '#F2F2F2',
    buttonDisabled: '#828282',
    buttonText: '#121212',
    link: '#A8C7FA',
    error: '#F2B8B5',
    focus: '#A8C7FA',
  },
};

export type Colors = (typeof palette)['light'];

export function useColors(): Colors {
  return palette[useColorScheme() === 'dark' ? 'dark' : 'light'];
}

/** react-native-web also reports keyboard focus to Pressable styles (absent on native). */
export type FocusableState = { pressed: boolean; focused?: boolean };

export const focusStyles = StyleSheet.create({
  ring: { outlineStyle: 'solid', outlineWidth: 3, outlineOffset: 2 },
});
