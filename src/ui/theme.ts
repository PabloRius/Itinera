import { Platform } from 'react-native';

/**
 * Paleta "cuaderno de viaje": papel, tinta y terracota.
 * Pocos colores, mucho contraste de texto y nada de degradados decorativos.
 */
export const color = {
  paper: '#F4EFE5',
  surface: '#FFFCF6',
  line: '#E3DACA',
  ink: '#1F2B29',
  inkSoft: '#56635F',
  inkFaint: '#8C948F',
  accent: '#B9482A',
  accentSoft: '#F2DCCD',
  sea: '#2D5F5D',
  // Mapa
  mapSea: '#E9E3D6',
  mapLand: '#FBF7EF',
  mapBorder: '#D5CAB5',
  mapVisited: '#E7B99B',
  danger: '#A12F2F',
} as const;

/** Rampa del mapa de calor: arena → terracota → vino. */
export const heatRamp = ['rgba(244,211,155,0)', '#F1CF8E', '#E59A5C', '#C9552F', '#8E2A3B', '#5A1830'] as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 40 } as const;
export const radius = { sm: 8, md: 14, lg: 22, pill: 999 } as const;

export const font = {
  display: 'Fraunces_600SemiBold',
  displayItalic: 'Fraunces_400Regular_Italic',
  body: Platform.select({ web: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', default: undefined }),
} as const;

/** Tamaños generosos: la usuaria principal lee mejor con letra grande. */
export const type = {
  hero: { fontFamily: font.display, fontSize: 40, lineHeight: 44, color: color.ink, letterSpacing: -0.5 },
  title: { fontFamily: font.display, fontSize: 28, lineHeight: 34, color: color.ink, letterSpacing: -0.3 },
  heading: { fontFamily: font.display, fontSize: 21, lineHeight: 27, color: color.ink },
  body: { fontFamily: font.body, fontSize: 17, lineHeight: 25, color: color.ink },
  small: { fontFamily: font.body, fontSize: 15, lineHeight: 21, color: color.inkSoft },
  label: {
    fontFamily: font.body,
    fontSize: 13,
    lineHeight: 18,
    color: color.inkFaint,
    letterSpacing: 0.8,
    textTransform: 'uppercase' as const,
    fontWeight: '600' as const,
  },
  number: { fontFamily: font.display, fontSize: 34, lineHeight: 38, color: color.ink },
} as const;

export const MAX_WIDTH = 760;
