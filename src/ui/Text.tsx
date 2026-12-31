import type { ComponentRef, Ref } from 'react';
import { Text as RNText, type TextProps as RNTextProps } from 'react-native';

import { useColors } from './theme';
import type { Colors, FontWeight, TypographyVariant } from './tokens';
import { fontStyle, useTypography } from './typography';

export interface TextProps extends RNTextProps {
  /** Step of the type scale (DESIGN.md § Typography). Default `body`. */
  variant?: TypographyVariant;
  /** Color token. Default `ink`. */
  color?: keyof Colors;
  /** Overrides the variant's weight with another loaded weight. */
  weight?: FontWeight;
  /** The native text (e.g. to move the focus to a Hoja's title). */
  ref?: Ref<ComponentRef<typeof RNText>>;
}

/**
 * Text of the type scale: Literata or Nunito with the real file of each weight, the color of the
 * current mode, scaling with the system font size (cap it with `maxFontSizeMultiplier`).
 */
export function Text({ variant = 'body', color = 'ink', weight, style, ...rest }: TextProps) {
  const colors = useColors();
  const settings = useTypography();
  return <RNText {...rest} style={[fontStyle(variant, settings, weight), { color: colors[color] }, style]} />;
}
