import type { ReactNode } from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { components } from '../tokens';

export type IconName =
  | 'leyendo'
  | 'biblioteca'
  | 'agregar'
  | 'descubrir'
  | 'perfil'
  | 'cerrar'
  | 'check'
  | 'alerta'
  | 'mas'
  | 'atras'
  | 'chevron'
  | 'quitar'
  | 'linterna';

export interface IconProps {
  name: IconName;
  color: string;
  /** Drawn size in px (24 grid). Default 24. */
  size?: number;
  /** Stroke on the 24 grid. Default 2.2 (DESIGN.md § Shapes). */
  strokeWidth?: number;
}

/**
 * Readi's own duotone icons (DESIGN.md § Shapes): solid 2.2 stroke with round caps and joins, and
 * the same color at 28 % as a decorative inner fill. They take the color of the text they go with
 * and are hidden from screen readers: the control around them carries the name.
 */
export function Icon({ name, color, size = 24, strokeWidth = components.iconStroke }: IconProps) {
  const fill = { fill: color, fillOpacity: components.iconFillOpacity };
  const stroke = {
    stroke: color,
    strokeWidth,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      pointerEvents="none"
    >
      {SHAPES[name](fill, stroke)}
    </Svg>
  );
}

type Paint = Record<string, string | number>;

const NONE = { fill: 'none' };

const SHAPES: Record<IconName, (fill: Paint, stroke: Paint) => ReactNode> = {
  // Open book.
  leyendo: (fill, stroke) => (
    <>
      <Path d="M12 7C9 5 6 4.7 3 5.5v13c3-.8 6-.5 9 1.5z" {...fill} {...stroke} />
      <Path d="M12 7c3-2 6-2.3 9-1.5v13c-3-.8-6-.5-9 1.5z" {...fill} {...stroke} />
    </>
  ),
  // Two books standing and one leaning on a shelf.
  biblioteca: (fill, stroke) => (
    <>
      <Rect x="3" y="4" width="4.5" height="16" rx="1.2" {...fill} {...stroke} />
      <Rect x="9.5" y="6" width="4.5" height="14" rx="1.2" {...fill} {...stroke} />
      <Rect
        x="15.6"
        y="5"
        width="4.5"
        height="15"
        rx="1.2"
        transform="rotate(-12 17.85 12.5)"
        {...fill}
        {...stroke}
      />
    </>
  ),
  agregar: (_fill, stroke) => <Path d="M12 5v14M5 12h14" {...NONE} {...stroke} />,
  // Compass.
  descubrir: (fill, stroke) => (
    <>
      <Circle cx="12" cy="12" r="9" {...fill} {...stroke} />
      <Path d="M15.5 8.5l-2 5-5 2 2-5z" {...NONE} {...stroke} />
    </>
  ),
  perfil: (fill, stroke) => (
    <>
      <Circle cx="12" cy="8.5" r="3.75" {...fill} {...stroke} />
      <Path d="M4.75 20c0-3.75 3.25-6.25 7.25-6.25s7.25 2.5 7.25 6.25z" {...fill} {...stroke} />
    </>
  ),
  cerrar: (_fill, stroke) => <Path d="M6.5 6.5l11 11M17.5 6.5l-11 11" {...NONE} {...stroke} />,
  check: (_fill, stroke) => <Path d="M5 12.5l4.5 4.5L19 7.5" {...NONE} {...stroke} />,
  // Circle with an exclamation mark: errors and notices (never color alone).
  alerta: (fill, stroke) => (
    <>
      <Circle cx="12" cy="12" r="9" {...fill} {...stroke} />
      <Path d="M12 7.5v5.5M12 16.5v.01" {...NONE} {...stroke} />
    </>
  ),
  // «…»: three dots (the Fila de libro's and the Ficha's menu).
  mas: (_fill, stroke) => <Path d="M5.5 12h.01M12 12h.01M18.5 12h.01" {...NONE} {...stroke} strokeWidth={3.4} />,
  // Back: a chevron to the left (the Ficha's header).
  atras: (_fill, stroke) => <Path d="M15 5.5L8.5 12l6.5 6.5" {...NONE} {...stroke} />,
  // A chevron down: something opens (the Chip de Estado of the Ficha).
  chevron: (_fill, stroke) => <Path d="M6 9.5l6 6 6-6" {...NONE} {...stroke} />,
  // Flashlight: the Escáner's Linterna.
  linterna: (fill, stroke) => (
    <>
      <Path d="M7 3.5h10v3l-2.5 4v9a1 1 0 0 1-1 1h-3a1 1 0 0 1-1-1v-9L7 6.5z" {...fill} {...stroke} />
      <Path d="M7 6.5h10M12 13.5v2" {...NONE} {...stroke} />
    </>
  ),
  // Trash can: «Quitar de mi Biblioteca».
  quitar: (fill, stroke) => (
    <>
      <Path d="M6.5 7.5h11l-.9 11.6a1.5 1.5 0 0 1-1.5 1.4H8.9a1.5 1.5 0 0 1-1.5-1.4z" {...fill} {...stroke} />
      <Path d="M4.5 7.5h15M9.5 7.5V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2.5M10.5 11.5v5M13.5 11.5v5" {...NONE} {...stroke} />
    </>
  ),
};
