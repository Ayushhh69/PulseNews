/**
 * Segmented - one choice out of a few, as square cells joined edge to edge.
 * The chosen cell takes the ink fill; the rest stay paper under the same
 * ink border.
 */
import React from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import AppText from './AppText';
import { layout, radius, rule, space } from '../constants/colors';
import { useTheme } from '../hooks/useTheme';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

interface SegmentedProps<T extends string> {
  /** Names the group for assistive technology */
  label: string;
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
}

function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: SegmentedProps<T>) {
  const { colors } = useTheme();

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={[styles.group, { borderColor: colors.borderStrong }]}
    >
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ selected, checked: selected }}
            onPress={() => onChange(option.value)}
            style={state => [
              styles.cell,
              index > 0 && {
                borderLeftWidth: rule.hair,
                borderLeftColor: colors.borderStrong,
              },
              {
                backgroundColor: selected
                  ? colors.activePill
                  : (state as { hovered?: boolean }).hovered || state.pressed
                  ? colors.surfaceElevated
                  : colors.surface,
              },
            ]}
          >
            <AppText
              variant="label"
              color={selected ? 'primary' : 'text'}
              numberOfLines={1}
            >
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  group: {
    flexDirection: 'row',
    alignSelf: 'flex-start',
    borderWidth: rule.hair,
    borderRadius: radius.card,
    overflow: 'hidden',
  },
  cell: {
    minHeight: layout.control - 2,
    minWidth: layout.control,
    paddingHorizontal: space.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default Segmented;
