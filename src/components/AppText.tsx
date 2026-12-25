/**
 * AppText - the one place text takes its face, size and colour.
 * Every piece of copy in the app goes through a variant here, so no screen
 * sets a font family or a literal colour of its own.
 */
import React from 'react';
import { Text, StyleSheet, type TextProps, type TextStyle } from 'react-native';
import { fonts, type as scale, type ThemeColors } from '../constants/colors';
import { useTheme } from '../hooks/useTheme';

export type TextVariant =
  | 'display'
  | 'statement'
  | 'headline'
  | 'title'
  | 'heading'
  | 'body'
  | 'reading'
  | 'label'
  | 'summary'
  | 'meta';

type ColorRole = Exclude<keyof ThemeColors, 'statusBar'>;

interface AppTextProps extends TextProps {
  variant?: TextVariant;
  /** A colour role from the theme; never a literal */
  color?: ColorRole;
  /** Marks the text as a heading for assistive technology */
  headingLevel?: 1 | 2 | 3;
}

const AppText: React.FC<AppTextProps> = ({
  variant = 'body',
  color = 'text',
  headingLevel,
  style,
  ...rest
}) => {
  const { colors, textScale } = useTheme();
  const scaled =
    textScale !== 1 && SCALED.has(variant)
      ? {
          fontSize: Math.round(SIZES[variant].fontSize * textScale),
          lineHeight: Math.round(SIZES[variant].lineHeight * textScale),
        }
      : null;
  const headingProps = headingLevel
    ? ({ role: 'heading', 'aria-level': headingLevel } as const)
    : null;

  return (
    <Text
      {...headingProps}
      {...rest}
      style={[styles[variant], scaled, { color: colors[color] }, style]}
    />
  );
};

const base: TextStyle = { fontFamily: fonts.body };

/** Size and leading of each variant, before the reader's text size */
const SIZES: Record<TextVariant, { fontSize: number; lineHeight: number }> = {
  display: { fontSize: scale.xl, lineHeight: 28 },
  headline: { fontSize: scale.xxl, lineHeight: 34 },
  statement: { fontSize: scale.xl, lineHeight: 28 },
  title: { fontSize: scale.lg, lineHeight: 24 },
  heading: { fontSize: scale.md, lineHeight: 22 },
  body: { fontSize: scale.md, lineHeight: 25 },
  reading: { fontSize: 18, lineHeight: 30 },
  label: { fontSize: scale.sm, lineHeight: 20 },
  meta: { fontSize: scale.sm, lineHeight: 20 },
  summary: { fontSize: scale.sm, lineHeight: 21 },
};

/**
 * Variants the text size setting scales: what is read. The masthead, the
 * labels on controls and the meta line (source, time, byline) hold still.
 */
const SCALED = new Set<TextVariant>([
  'headline',
  'statement',
  'title',
  'heading',
  'body',
  'reading',
  'summary',
]);

const head: TextStyle = { fontFamily: fonts.display, fontWeight: '700' };

const styles = StyleSheet.create({
  display: { ...head, ...SIZES.display, letterSpacing: -0.6 },
  headline: { ...head, ...SIZES.headline, letterSpacing: -0.7 },
  statement: { ...head, ...SIZES.statement, letterSpacing: -0.5 },
  title: { ...head, ...SIZES.title, letterSpacing: -0.3 },
  heading: { ...head, ...SIZES.heading, letterSpacing: -0.15 },
  body: { ...base, ...SIZES.body, fontWeight: '400' },
  reading: { ...base, ...SIZES.reading, fontWeight: '400' },
  label: { ...base, ...SIZES.label, fontWeight: '500' },
  meta: {
    ...base,
    ...SIZES.meta,
    fontWeight: '400',
    fontVariant: ['tabular-nums'],
  },
  summary: { ...base, ...SIZES.summary, fontWeight: '400' },
});

export default AppText;
