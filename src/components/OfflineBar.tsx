/**
 * OfflineBar - one line, next to the tab bar, while the device is offline.
 * It says what still works rather than only what is wrong.
 */
import React from 'react';
import { View, StyleSheet } from 'react-native';
import AppText from './AppText';
import { rule, space } from '../constants/colors';
import { useTheme } from '../hooks/useTheme';
import { useOnline } from '../hooks/useOnline';

const OfflineBar: React.FC = () => {
  const { colors } = useTheme();
  const online = useOnline();

  if (online) {
    return null;
  }
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[
        styles.bar,
        {
          backgroundColor: colors.surfaceElevated,
          borderTopColor: colors.border,
        },
      ]}
    >
      <AppText variant="meta" color="text" style={styles.text}>
        You are offline. Saved articles and the last feed loaded are still
        here.
      </AppText>
    </View>
  );
};

const styles = StyleSheet.create({
  bar: {
    borderTopWidth: rule.hair,
    paddingVertical: space.xs,
    paddingHorizontal: space.md,
  },
  text: {
    textAlign: 'center',
  },
});

export default OfflineBar;
