/* Hallmark · shape: app screen · genre: modern-minimal · theme: Dose (deal 1/3, seed calm-news-reader-app-ee30·fbf78c1a·2026-12-25·r0) · redesign: full
 * nav: four tabs as plain words (bottom on a phone, beside the wordmark from 900px), Settings one level down behind a link · signature: the headline, the only heavy type in a row, on warm paper with one green · states: loading, empty, error, offline, full · dose: white ground, flat (no plastic bands, no window light: the screens are for reading), plus a derived night colourway for the app's light/dark/system setting
 * axes: light/grotesk-sans/chromatic-green · posture: restrained · contrast: pass · modes: light+dark · finish-review: subagent · 8 findings · 7 resolved 1 partial · gap: none · v2.0.0 */
/* Hallmark · pre-emit critique: P4 H5 E4 S3 R5 V5 · weakest: S, a quiet reader can look like any quiet reader; the warm paper against green-black ink and the single pharmacy green are what is left to carry it, and the blackletter masthead, the double rule and the third face were cut to get there */
/* Hallmark · waive 26b · no :active or :disabled rule in CSS, the app's controls are React Native Pressables · Button.tsx and the Pressable rows draw pressed, hover, selected and disabled from these tokens in their style functions, which the static tier cannot read */
/* Hallmark · dismissed F25 · the feed scrolls inside the app's own list, so the 375 capture holds one window of rows and the 1440 capture another; no row is hidden on a phone */
/* Hallmark · answered F26 · the heads that end on a stub are publishers' headlines; the web shell sets text-wrap: balance on headings and no headline is rewritten */
/* Hallmark · dismissed F1 · the straight quotes reported in the screens are JSX attribute delimiters, and the ones in headlines are the publishers' own text */
/* Hallmark · dropped the blackletter masthead, the double rule and the Grenze statement face · the owner asked for aesthetic and minimalistic; the wordmark is now the display grotesk at title size and rules are single hairlines */
/* Hallmark · dismissed kept · the figures reported gone, 10:36am and 42minutes, are the feed's "Updated" clock time and one article's age; both move with the minute of the capture and nothing was removed */
/* Hallmark · reworded the "PulseNews" label over the first-run heading to the wordmark "Pulse News" · 54, small type announcing a heading; the wordmark is the one legal form */
/* Hallmark · dropped DM Mono, the theme's outlier · the reader has no dose or timetable column; times stay in the body face with tabular figures, which keeps the screens to two faces */

/**
 * Design tokens for PulseNews: the single place a colour, a face, a radius
 * or a step of the scale is declared. Components read colours through
 * `useTheme()` and everything else from the named exports below; no
 * component holds a literal colour or font family.
 *
 * Source values are the Dose theme's oklch tokens, converted to sRGB hex
 * because React Native does not parse oklch(). The source is noted beside
 * each value. The night colourway is derived on the same hues: paper at
 * L 17.5%, ink at L 93%, the green lifted and de-saturated.
 */
import { Platform } from 'react-native';

export interface ThemeColors {
  /** Page ground (paper) */
  background: string;
  /** Surface that sits on the page: bars and rows. Flat, same as paper */
  surface: string;
  /** A raised or tinted band (paper-2) */
  surfaceElevated: string;
  /** Primary text (ink) */
  text: string;
  /** Secondary text (ink-2) */
  textSecondary: string;
  /** Labels, captions and meta (muted) */
  textTertiary: string;
  /** The one pigment: primary action, current selection, state */
  primary: string;
  /** Soft wash of the pigment: a pressed or selected row */
  primaryLight: string;
  /** Text on a pigment fill */
  primaryText: string;
  /** The pigment one step deeper: hover and pressed on the primary */
  primaryPressed: string;
  /** Hairline rule between rows */
  border: string;
  /** Ink rule: a section's top edge, a field's edge, a ghost button */
  borderStrong: string;
  /** Keyboard focus ring */
  focus: string;
  /** Error and destructive */
  error: string;
  /** Success */
  success: string;
  /** Warning */
  warning: string;
  /** Current category: text */
  activePill: string;
  /** Text on a filled selection */
  activePillText: string;
  /** Resting category: ground */
  inactivePill: string;
  /** Resting category: text */
  inactivePillText: string;
  /** Skeleton placeholder block (paper-3) */
  skeleton: string;
  /** Lighter skeleton block (paper-2) */
  shimmer: string;
  /** Hover wash on a row */
  readOverlay: string;
  /** Status bar style */
  statusBar: 'light-content' | 'dark-content';
  /** Tab bar ground */
  tabBar: string;
  /** Tab bar top rule */
  tabBarBorder: string;
  /** Search field ground */
  searchBackground: string;
  /** Saved state */
  bookmarkActive: string;
  /** Shadows are off in this system; kept so native shadow props resolve */
  shadow: string;
}

export const LightTheme: ThemeColors = {
  background: '#FAF7EF', // --color-paper oklch(97.6% 0.011 88)
  surface: '#FAF7EF',
  surfaceElevated: '#E9F4EB', // --color-paper-2 oklch(95.6% 0.016 150)
  text: '#0C1C16', // --color-ink oklch(21% 0.025 170), 16.4:1 on paper
  textSecondary: '#26342F', // --color-ink-2 oklch(31% 0.02 170), 12.2:1
  textTertiary: '#4F5F57', // --color-muted oklch(47% 0.024 165), 6.3:1 on paper
  primary: '#006B40', // --color-accent oklch(46% 0.12 160), 6.1:1 on paper
  primaryLight: '#CCEEDA', // --color-accent-soft oklch(92% 0.045 160)
  primaryText: '#F8FDFA', // --color-accent-ink oklch(99% 0.006 160), 6.4:1 on accent
  primaryPressed: '#005534', // --color-accent-deep oklch(39% 0.1 162)
  border: '#CBD6C9', // --color-rule oklch(86.5% 0.022 140)
  borderStrong: '#74857D', // --color-edge oklch(60% 0.024 165), 3.6:1 on paper
  focus: '#006B38', // --color-focus oklch(45% 0.14 160), 6.2:1 on paper
  error: '#A92321', // --color-error oklch(48% 0.17 27), 6.7:1 on paper
  success: '#006B40', // the one green does every signal
  warning: '#755010', // oklch(46% 0.09 75), 6.8:1 on paper
  activePill: '#CCEEDA',
  activePillText: '#0C1C16', // ink on accent-soft, 14.1:1
  inactivePill: '#FAF7EF',
  inactivePillText: '#4F5F57',
  skeleton: '#D9ECDF', // --color-paper-3 oklch(92.5% 0.026 155)
  shimmer: '#E9F4EB',
  readOverlay: '#E9F4EB',
  statusBar: 'dark-content',
  tabBar: '#FAF7EF',
  tabBarBorder: '#CBD6C9',
  searchBackground: '#FAF7EF',
  bookmarkActive: '#006B40',
  shadow: 'transparent',
};

export const DarkTheme: ThemeColors = {
  background: '#0C1210', // paper oklch(17.5% 0.01 170)
  surface: '#0C1210',
  surfaceElevated: '#131A17', // paper-2 oklch(21% 0.013 168): elevation is lighter
  text: '#E2EAE5', // ink oklch(93% 0.01 160), 15.5:1 on paper
  textSecondary: '#C7D0CB', // ink-2 oklch(85% 0.012 160), 12.0:1
  textTertiary: '#9AA9A1', // muted oklch(72% 0.02 165), 7.7:1 on paper
  primary: '#6DC799', // accent oklch(76% 0.11 160), 9.2:1 on paper
  primaryLight: '#153223', // accent-soft oklch(29% 0.045 160)
  primaryText: '#05100B', // accent-ink oklch(16% 0.02 165), 9.4:1 on accent
  primaryPressed: '#93DAB3', // accent-deep oklch(83% 0.09 160)
  border: '#2C3530', // rule oklch(32% 0.016 160)
  borderStrong: '#64736C', // edge oklch(54% 0.02 165), 3.8:1 on paper
  focus: '#6BCF9D', // focus oklch(78% 0.12 160), 9.9:1 on paper
  error: '#F2897E', // oklch(74% 0.13 27), 7.8:1 on paper
  success: '#6DC799',
  warning: '#E4B572', // oklch(80% 0.1 75)
  activePill: '#1C3C2B', // oklch(33% 0.055 160); the green label is the second cue
  activePillText: '#E2EAE5',
  inactivePill: '#0C1210',
  inactivePillText: '#9AA9A1',
  skeleton: '#19231F', // paper-3 oklch(24.5% 0.016 166)
  shimmer: '#131A17',
  readOverlay: '#131A17',
  statusBar: 'light-content',
  tabBar: '#0C1210',
  tabBarBorder: '#2C3530',
  searchBackground: '#0C1210',
  bookmarkActive: '#6DC799',
  shadow: 'transparent',
};

/**
 * Faces. The web build loads Schibsted Grotesk and Instrument Sans from
 * index.html. The native projects do not bundle them, so native falls back
 * to the system sans until the font files are linked.
 */
export const fonts = {
  /** Schibsted Grotesk 700: the wordmark, screen titles and headlines */
  display: Platform.select({
    web: '"Schibsted Grotesk", ui-sans-serif, system-ui, sans-serif',
    default: undefined,
  }) as string | undefined,
  /** The same face: kept as a name so a lead headline can change alone */
  statement: Platform.select({
    web: '"Schibsted Grotesk", ui-sans-serif, system-ui, sans-serif',
    default: undefined,
  }) as string | undefined,
  /** Instrument Sans 400 and 500: everything else */
  body: Platform.select({
    web: '"Instrument Sans", ui-sans-serif, system-ui, sans-serif',
    default: undefined,
  }) as string | undefined,
};

/** Fixed type scale, ratio 1.2 from 16: five sizes in use */
export const type = {
  xs: 12,
  sm: 14,
  md: 16,
  lg: 19,
  xl: 23,
  xxl: 28,
  display: 28,
} as const;

/** Spacing scale */
export const space = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  lg: 24,
  xl: 40,
  xxl: 64,
} as const;

/** One radius for controls, fields and pictures */
export const radius = {
  card: 10,
} as const;

/** Rule weights */
export const rule = {
  hair: 1,
  /** Kept so older call sites resolve; the double rule is gone */
  double: 1,
} as const;

/** Layout constants */
export const layout = {
  /** Content never runs wider than this; the gutters grow instead */
  container: 1120,
  /** Reading measure for an article */
  measure: 620,
  /** From this width the tabs move into the masthead and lists take two columns */
  wide: 900,
  /** Height of a control; also the smallest touch target */
  control: 44,
} as const;

/** Motion: state only */
export const motion = {
  micro: 120,
  short: 220,
} as const;
