// The four looks as data: Paper and Slate, each light and dark. The values are the accepted ones
// (mockups/phone-app/tokens.css); only the layout of the screens changed in the rebuild.

export type LookName = 'paper' | 'slate';
export type Mode = 'light' | 'dark';
export type ModePref = Mode | 'system';

export interface Palette {
  ground: string;
  surface: string;
  /** The sheet a group of controls sits on. */
  group: string;
  /** The chosen one of a few, lifted off its tinted track. */
  raised: string;
  /** What it is lifted off. */
  track: string;
  tint: string;
  tint2: string;
  line: string;
  lineStrong: string;
  ink1: string;
  ink2: string;
  ink3: string;
  icon: string;
  accent: string;
  accentFill: string;
  accentTint: string;
  main: string;
  mainInk: string;
  stamp: string;
  stampTint: string;
  good: string;
  goodTint: string;
  attention: string;
  attentionTint: string;
  danger: string;
  dangerTint: string;
  scrim: string;
  knob: string;
}

export const LOOKS: Record<LookName, Record<Mode, Palette>> = {
  paper: {
    light: {
      ground: '#F5F0E6',
      surface: '#FCF9F3',
      group: '#FCF9F3',
      raised: '#FFFFFF',
      track: '#ECE4D4',
      tint: '#ECE4D4',
      tint2: '#E2D8C5',
      line: '#E3DACA',
      lineStrong: '#CEC2AB',
      ink1: '#23201B',
      ink2: '#564F44',
      ink3: '#6B6255',
      icon: '#857B6B',
      accent: '#28489B',
      accentFill: '#2F55B5',
      accentTint: '#DBE2F2',
      main: '#23201B',
      mainInk: '#FCF9F3',
      stamp: '#553B69',
      stampTint: '#E9DFEC',
      good: '#2B6443',
      goodTint: '#DCE8D9',
      attention: '#84490F',
      attentionTint: '#F3E1C6',
      danger: '#A33A33',
      dangerTint: '#F4DDD6',
      scrim: 'rgba(35,32,27,0.38)',
      knob: '#FFFFFF',
    },
    dark: {
      ground: '#181613',
      surface: '#24211C',
      group: '#211E1A',
      raised: '#4A4338',
      track: '#2F2A23',
      tint: '#2A2620',
      tint2: '#38332A',
      line: '#312C25',
      lineStrong: '#4A4338',
      ink1: '#F0EADF',
      ink2: '#BDB4A4',
      ink3: '#9C9282',
      icon: '#8B8273',
      accent: '#A9BCF2',
      accentFill: '#5F7FD6',
      accentTint: '#283150',
      main: '#F0EADF',
      mainInk: '#181613',
      stamp: '#E8DBF0',
      stampTint: '#3F3148',
      good: '#86C29D',
      goodTint: '#25382C',
      attention: '#E2A566',
      attentionTint: '#47321C',
      danger: '#EC8A80',
      dangerTint: '#4A2A26',
      scrim: 'rgba(0,0,0,0.55)',
      knob: '#FFFFFF',
    },
  },
  slate: {
    light: {
      ground: '#FFFFFF',
      surface: '#FFFFFF',
      group: '#F7F6F5',
      raised: '#FFFFFF',
      track: '#E9E8E5',
      tint: '#F4F3F2',
      tint2: '#E9E8E5',
      line: '#EFEEEC',
      lineStrong: '#DDDCD8',
      ink1: '#2C2C2B',
      ink2: '#5F5E59',
      ink3: '#6E6B66',
      icon: '#8E8B86',
      accent: '#1A62BE',
      accentFill: '#2383E2',
      accentTint: '#E5F2FC',
      main: '#2C2C2B',
      mainInk: '#FFFFFF',
      stamp: '#553B69',
      stampTint: '#F3EBF9',
      good: '#2A6B47',
      goodTint: '#E8F1EC',
      attention: '#8A4F1C',
      attentionTint: '#FBEBDE',
      danger: '#B5443B',
      dangerTint: '#FCE9E7',
      scrim: 'rgba(15,15,15,0.4)',
      knob: '#FFFFFF',
    },
    dark: {
      ground: '#191919',
      surface: '#252525',
      group: '#222222',
      raised: '#484846',
      track: '#2F2F2E',
      tint: '#262626',
      tint2: '#333332',
      line: '#2C2C2B',
      lineStrong: '#414140',
      ink1: '#F0EFED',
      ink2: '#ADA9A3',
      ink3: '#96938E',
      icon: '#8E8B86',
      accent: '#6BA5EE',
      accentFill: '#2383E2',
      accentTint: '#233850',
      main: '#E6E5E3',
      mainInk: '#191919',
      stamp: '#F3EBF9',
      stampTint: '#3C2D47',
      good: '#6FB38C',
      goodTint: '#263D30',
      attention: '#E09A52',
      attentionTint: '#53361F',
      danger: '#F0938A',
      dangerTint: '#502C29',
      scrim: 'rgba(0,0,0,0.6)',
      knob: '#FFFFFF',
    },
  },
};

/** Space in clear steps (his rule: nearly equal gaps read as crowded). */
export const space = { hair: 2, xs: 6, s: 10, m: 16, l: 24, xl: 36, gutter: 20, tap: 44 } as const;

export const radius = { tag: 7, field: 14, row: 12, card: 18, group: 18, sheet: 28, pill: 999 } as const;

/** One easing and two durations for the whole app. */
export const motion = { quick: 100, moment: 200 } as const;

/**
 * Type. Literata is Kaaga's own words and nothing else; Figtree is the person and the app.
 * Each family is loaded per weight (Android has no synthetic weights for a bundled font), so a
 * variant names its file, never a fontWeight.
 */
export const fonts = {
  sans: 'Figtree_400Regular',
  sansMedium: 'Figtree_500Medium',
  sansSemi: 'Figtree_600SemiBold',
  sansBold: 'Figtree_700Bold',
  serif: 'Literata_400Regular',
  serifMedium: 'Literata_500Medium',
  serifItalic: 'Literata_400Regular_Italic',
  serifSemi: 'Literata_600SemiBold',
} as const;

export interface TypeStyle {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  letterSpacing?: number;
}

export const type = {
  /** A screen's own name, in its bar. */
  title: { fontFamily: fonts.sansBold, fontSize: 26, lineHeight: 32, letterSpacing: -0.5 },
  /** A sheet's title, a bar title on an inner page. */
  head: { fontFamily: fonts.sansSemi, fontSize: 17, lineHeight: 22 },
  /** The one small label line a block gets. */
  section: { fontFamily: fonts.sansSemi, fontSize: 13.5, lineHeight: 18 },
  row: { fontFamily: fonts.sansMedium, fontSize: 16, lineHeight: 21 },
  body: { fontFamily: fonts.sans, fontSize: 16, lineHeight: 23 },
  ui: { fontFamily: fonts.sansSemi, fontSize: 14.5, lineHeight: 20 },
  meta: { fontFamily: fonts.sans, fontSize: 13.5, lineHeight: 18 },
  small: { fontFamily: fonts.sansMedium, fontSize: 12, lineHeight: 16 },
  /** Kaaga's note or question on Home. */
  voiceL: { fontFamily: fonts.serifMedium, fontSize: 20, lineHeight: 28 },
  /** Kaaga's words at reading size (the conversation). */
  voice: { fontFamily: fonts.serif, fontSize: 16.5, lineHeight: 25 },
  voiceS: { fontFamily: fonts.serif, fontSize: 15, lineHeight: 22 },
} as const satisfies Record<string, TypeStyle>;

export type TypeName = keyof typeof type;
