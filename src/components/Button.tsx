/**
 * Button - the app's one control recipe.
 *
 * primary: the pigment fill, one per screen.
 * ghost:   a 1px ink border on paper.
 * quiet:   a typeset word; used inside rows and bars.
 * Each handles rest, hover (web), pressed, focus (web, via the global
 * :focus-visible ring in index.html), selected and disabled.
 */
import React from 'react';
import {
  Pressable,
  StyleSheet,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import AppText from './AppText';
import { layout, radius, rule, space } from '../constants/colors';
import { useTheme } from '../hooks/useTheme';

export type ButtonVariant = 'primary' | 'ghost' | 'quiet';

interface ButtonProps extends Omit<PressableProps, 'style' | 'children'> {
  label: string;
  variant?: ButtonVariant;
  /** A toggled-on control (a saved article, a chosen option) */
  selected?: boolean;
  /** Destructive: the label takes the error colour */
  destructive?: boolean;
  style?: StyleProp<ViewStyle>;
}

interface WebPressState {
  pressed: boolean;
  hovered?: boolean;
}

const Button: React.FC<ButtonProps> = ({
  label,
  variant = 'ghost',
  selected = false,
  destructive = false,
  disabled,
  style,
  accessibilityLabel,
  ...rest
}) => {
  const { colors } = useTheme();

  const labelColor = (() => {
    if (variant === 'primary') {
      return 'primaryText' as const;
    }
    if (destructive) {
      return 'error' as const;
    }
    if (selected || variant === 'quiet') {
      return 'primary' as const;
    }
    return 'text' as const;
  })();

  return (
    <Pressable
      {...rest}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: Boolean(disabled), selected }}
      style={state => {
        const { pressed, hovered } = state as WebPressState;
        const active = pressed || hovered;
        let backgroundColor: string | undefined;
        let borderColor: string | undefined;

        if (variant === 'primary') {
          backgroundColor = active ? colors.primaryPressed : colors.primary;
          borderColor = backgroundColor;
        } else if (variant === 'ghost') {
          backgroundColor = selected
            ? colors.primaryLight
            : active
            ? colors.surfaceElevated
            : colors.surface;
          borderColor = selected ? colors.primary : colors.borderStrong;
        } else {
          backgroundColor = active ? colors.surfaceElevated : undefined;
        }

        return [
          styles.base,
          variant === 'quiet' ? styles.quiet : styles.boxed,
          { backgroundColor, borderColor },
          disabled && styles.disabled,
          style,
        ];
      }}
    >
      <AppText variant="label" color={labelColor} numberOfLines={1}>
        {label}
      </AppText>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  base: {
    minHeight: layout.control,
    minWidth: layout.control,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.card,
  },
  boxed: {
    paddingHorizontal: space.md,
    borderWidth: rule.hair,
  },
  quiet: {
    paddingHorizontal: space.xs,
  },
  disabled: {
    opacity: 0.55,
  },
});

export default Button;
