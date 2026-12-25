/**
 * NavRow - a row that leads one level down: its name, and beside it what
 * is set there now.
 */
import React from 'react';
import { Pressable, View, StyleSheet } from 'react-native';
import AppText from './AppText';
import { layout, rule, space } from '../constants/colors';
import { useTheme } from '../hooks/useTheme';

interface NavRowProps {
  label: string;
  /** What is set there now: "3 topics", "07:00" */
  detail?: string;
  onPress: () => void;
  accessibilityLabel?: string;
}

const NavRow: React.FC<NavRowProps> = ({
  label,
  detail,
  onPress,
  accessibilityLabel,
}) => {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={
        accessibilityLabel ?? (detail ? `${label}, ${detail}` : label)
      }
      onPress={onPress}
      style={state => [
        styles.row,
        {
          borderBottomColor: colors.border,
          backgroundColor:
            (state as { hovered?: boolean }).hovered || state.pressed
              ? colors.readOverlay
              : undefined,
        },
      ]}
    >
      <AppText variant="heading" style={styles.label} numberOfLines={2}>
        {label}
      </AppText>
      {detail ? (
        <View style={styles.detail}>
          <AppText variant="meta" color="textSecondary" numberOfLines={1}>
            {detail}
          </AppText>
        </View>
      ) : null}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    minHeight: layout.control + space.sm,
    paddingVertical: space.sm,
    borderBottomWidth: rule.hair,
  },
  label: {
    flex: 1,
    minWidth: 0,
  },
  detail: {
    flexShrink: 1,
    maxWidth: '50%',
  },
});

export default NavRow;
